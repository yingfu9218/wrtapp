import type {
  AccessLimitMode,
  AppFilterApp,
  AppFilterCategory,
  AppFilterPeriod,
  AppFilterRule,
  AppFilterRuleKind,
  AppFilterUser,
} from '@/types/router';

type JsonRecord = Record<string, any>;

/** 每日上限与 fwx_mac_filter.c 的 get_limit_max_value 一致。 */
export const accessLimitMax = { duration: 1440, flow: 1_048_576 } as const;
export const maxAppFilterPeriods = 16;
/** 内核 MAX_APP_ID_PER_RULE，超出的应用会被静默忽略。 */
const maxAppsPerRule = 1024;
const maxAppId = 65_535;

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const macPattern = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i;
const limitModes: AccessLimitMode[] = ['range', 'duration', 'flow'];

const asArray = (value: unknown): any[] => (Array.isArray(value) ? value : []);

export function expandAppIds(value: unknown): number[] {
  const ids = new Set<number>();
  asArray(value).forEach((item) => {
    const match = String(item).trim().match(/^(\d+)(?:-(\d+))?$/);
    if (!match) return;
    const start = Number(match[1]);
    const end = Math.min(Number(match[2] ?? match[1]), maxAppId);
    for (let id = Math.max(1, start); id <= end; id += 1) ids.add(id);
  });
  return [...ids].sort((a, b) => a - b);
}

export function compressAppIds(value: number[]): string[] {
  const ids = [...new Set(value)].sort((a, b) => a - b);
  const result: string[] = [];
  let start = 0;
  for (let index = 1; index <= ids.length; index += 1) {
    if (ids[index] === ids[index - 1] + 1) continue;
    const first = ids[start];
    const last = ids[index - 1];
    result.push(first === last ? String(first) : `${first}-${last}`);
    start = index;
  }
  return result;
}

export function parseAppFilterCategories(value: unknown): AppFilterCategory[] {
  return asArray(value).map((category: JsonRecord) => ({
    name: String(category?.name ?? '未分类'),
    apps: asArray(category?.app_list).flatMap((item): AppFilterApp[] => {
      // “1001,名称” 或 “1001,名称,0”，末位 0 表示没有图标。
      const [rawId, name] = String(item).split(',');
      const id = Number(rawId);
      return Number.isInteger(id) && id > 0
        ? [{ id, name: name || `应用 ${id}` }]
        : [];
    }),
  }));
}

export function parseAppFilterUser(value: JsonRecord): AppFilterUser {
  const mac = String(value.mac ?? '');
  const ip = String(value.ip ?? '').trim();
  const hostname = String(value.hostname ?? '').trim();
  return {
    mac,
    name:
      String(value.nickname ?? '').trim() ||
      (hostname === '*' ? '' : hostname) ||
      ip ||
      mac,
    ip: ip || undefined,
    online: Number(value.online ?? 0) === 1,
  };
}

function parsePeriod(value: JsonRecord): AppFilterPeriod {
  return {
    weekdays: asArray(value.weekdays)
      .map(Number)
      .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6),
    start: String(value.start_time ?? '00:00'),
    end: String(value.end_time ?? '23:59'),
  };
}

function parseDailyLimits(value: unknown): number[] {
  const limits = [0, 0, 0, 0, 0, 0, 0];
  String(value ?? '')
    .split(',')
    .forEach((item) => {
      const match = item.trim().match(/^([0-6]):(\d+)$/);
      if (match) limits[Number(match[1])] = Number(match[2]);
    });
  return limits;
}

export function parseAppFilterRule(
  kind: AppFilterRuleKind,
  value: JsonRecord,
): AppFilterRule {
  const limitMode =
    kind === 'access' ? (limitModes[Number(value.time_mode) - 1] ?? 'range') : 'range';
  return {
    kind,
    id: Number(value.id),
    name: String(value.name ?? ''),
    enabled: Number(value.enabled ?? 1) === 1,
    scope: Number(value.mode) === 2 ? 'single' : 'all',
    mac: String(value.user_mac ?? ''),
    userName: String(value.user_name ?? ''),
    periods:
      limitMode === 'range' ? asArray(value.time_rules).map(parsePeriod) : [],
    filterQuic: Number(value.filter_quic ?? 0) === 1,
    appIds: expandAppIds(value.app_ids),
    limitMode,
    dailyLimits: parseDailyLimits(
      limitMode === 'flow' ? value.flow_limit : value.time_limit,
    ),
  };
}

/**
 * OpenAppFilter 7.x 的写接口会把请求 JSON 放进单引号后交给 system()，
 * 因此任何文本字段都不能带单引号或控制字符，否则会在路由器上注入命令。
 */
const unsafeText = /['\u0000-\u001f\u007f]/;

export function validateAppFilterRule(input: AppFilterRule): AppFilterRule {
  const name = input.name.trim();
  if (!name) throw new Error('请输入规则名称');
  if (name.length > 32) throw new Error('规则名称不能超过 32 个字符');
  if (unsafeText.test(name)) throw new Error('规则名称不能包含单引号或控制字符');

  const single = input.scope === 'single';
  if (single && !macPattern.test(input.mac)) throw new Error('请选择一台设备');
  const rule: AppFilterRule = {
    ...input,
    name,
    mac: single ? input.mac : '',
    userName: single
      ? input.userName
          .replace(new RegExp(unsafeText.source, 'g'), '')
          .trim()
          .slice(0, 32) || input.mac
      : '',
  };

  if (rule.kind === 'app' || rule.limitMode === 'range') {
    if (!rule.periods.length) throw new Error('请至少添加一个时段');
    if (rule.periods.length > maxAppFilterPeriods) {
      throw new Error(`时段不能超过 ${maxAppFilterPeriods} 个`);
    }
    rule.periods.forEach((period) => {
      if (!period.weekdays.length) throw new Error('每个时段至少选择一天');
      if (!timePattern.test(period.start) || !timePattern.test(period.end)) {
        throw new Error('时间必须使用 24 小时 HH:MM 格式');
      }
      if (period.start === period.end) {
        throw new Error('开始时间和结束时间不能相同');
      }
    });
  } else {
    const max = accessLimitMax[rule.limitMode];
    if (
      rule.dailyLimits.length !== 7 ||
      rule.dailyLimits.some(
        (value) => !Number.isInteger(value) || value < 0 || value > max,
      )
    ) {
      throw new Error(`每日限额必须在 0–${max} 之间`);
    }
    if (rule.dailyLimits.every((value) => value === 0)) {
      throw new Error('0 表示不限，请至少为一天设置限额');
    }
  }
  if (rule.kind === 'app') {
    if (!rule.appIds.length) throw new Error('请至少选择一个应用');
    if (rule.appIds.length > maxAppsPerRule) {
      throw new Error(`单条规则最多选择 ${maxAppsPerRule} 个应用`);
    }
  }
  return rule;
}

function commonPayload(rule: AppFilterRule): JsonRecord {
  return {
    ...(rule.id == null ? {} : { id: rule.id }),
    name: rule.name,
    mode: rule.scope === 'single' ? 2 : 1,
    user_mac: rule.mac,
    user_name: rule.userName,
    enabled: rule.enabled ? 1 : 0,
  };
}

const periodsPayload = (periods: AppFilterPeriod[]) =>
  periods.map((period) => ({
    weekdays: [...period.weekdays].sort((a, b) => a - b),
    start_time: period.start,
    end_time: period.end,
  }));

/** update_filter_rule 会先清空时段和应用，因此必须始终提交完整规则。 */
export function appFilterRulePayload(rule: AppFilterRule): JsonRecord {
  return {
    ...commonPayload(rule),
    filter_quic: rule.filterQuic ? 1 : 0,
    time_rules: periodsPayload(rule.periods),
    app_ids: compressAppIds(rule.appIds),
  };
}

export function accessRulePayload(rule: AppFilterRule): JsonRecord {
  const limits = [1, 2, 3, 4, 5, 6, 0]
    .map((day) => `${day}:${rule.dailyLimits[day]}`)
    .join(',');
  return {
    ...commonPayload(rule),
    time_mode: limitModes.indexOf(rule.limitMode) + 1,
    ...(rule.limitMode === 'range'
      ? { time_rules: periodsPayload(rule.periods) }
      : rule.limitMode === 'duration'
        ? { time_limit: limits }
        : { flow_limit: limits }),
  };
}
