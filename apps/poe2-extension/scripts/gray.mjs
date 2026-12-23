// 完整扩展与两个独立词典入口共用相同的灰区开关。
export function grayEnabled(args = process.argv, env = process.env) {
  return !/^(0|false)$/i.test(env.DICT_ENABLE_GRAY ?? '') && !args.includes('--no-gray')
}
