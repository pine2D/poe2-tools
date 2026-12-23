import { REPOE_SKILL_GEMS_URL, trade2Url } from '../config'

export function fixtureBodies(
  read: (file: string) => string,
  zhStats: string,
): Map<string, string> {
  return new Map<string, string>([
    [trade2Url('en', 'stats'), read('trade2-stats-en.json')],
    [trade2Url('en', 'items'), read('trade2-items-en-mini.json')],
    [trade2Url('zh-CN', 'stats'), zhStats],
    [trade2Url('zh-TW', 'stats'), zhStats],
    [trade2Url('zh-CN', 'leagues'), '{"result":[{"id":"L","realm":"poe2","text":"测试联盟"}]}'],
    [trade2Url('zh-TW', 'leagues'), '{"result":[]}'],
    [REPOE_SKILL_GEMS_URL, read('repoe-skill-gems-mini.json')],
  ])
}
