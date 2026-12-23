import { parseAst } from 'rolldown/parseAst'
import type { ESTree } from 'rolldown/utils'
import type { Snapshot, TitleRows } from './passives'

type Node = { id?: string; name?: string; skill?: number }
type Nodes = Record<string, Node>

export function resourceFile(
  source: string,
  part: 'passive-tree' | 'index.vue_vue_type_style_index_0_lang' | 'tree',
) {
  const files = new Set<string>()
  for (const [, file] of source.matchAll(/["']\.\/([\w.-]+\.js)["']/g)) {
    if (file?.startsWith(`${part}-`) && /^[\w-]+\.js$/.test(file.slice(part.length + 1)))
      files.add(file)
  }
  const [file] = files
  if (!file || files.size !== 1) throw Error(`WeGame 天赋资源缺失或不唯一 ${part}`)
  return file
}

function fields(obj: ESTree.ObjectExpression) {
  const map = new Map<string, ESTree.Expression>()
  for (const field of obj.properties) {
    if (field.type !== 'Property' || field.computed || field.kind !== 'init' || field.method)
      throw Error('不支持动态天赋字段')
    const key =
      field.key.type === 'Identifier'
        ? field.key.name
        : field.key.type === 'Literal'
          ? String(field.key.value)
          : null
    if (!key || map.has(key)) throw Error(`天赋字段重复或无效 ${key}`)
    map.set(key, field.value)
  }
  return map
}

// 其他常量也可能通过调用或赋值改变 nodes。只接受纯数据模块。
function staticValue(value: ESTree.Expression): boolean {
  switch (value.type) {
    case 'Literal':
    case 'Identifier':
      return true
    case 'TemplateLiteral':
      return value.expressions.length === 0
    case 'UnaryExpression':
      return (value.operator === '-' || value.operator === '!') && value.argument.type === 'Literal'
    case 'ObjectExpression':
      return value.properties.every(
        (p) => p.type === 'Property' && !p.computed && p.kind === 'init' && staticValue(p.value),
      )
    case 'ArrayExpression':
      return value.elements.every((e) => e !== null && e.type !== 'SpreadElement' && staticValue(e))
    default:
      return false
  }
}

// 只检查公开数据模块的静态语法树。禁止执行远端模块，替换天赋也不进入主树。
export function parseWeGame(body: string): Nodes {
  const program = parseAst(body)
  const objects = new Map<string, ESTree.ObjectExpression>()
  let name: string | undefined
  for (const stmt of program.body) {
    if (stmt.type === 'ExportNamedDeclaration' && !stmt.source && !stmt.declaration) {
      for (const spec of stmt.specifiers) {
        if (
          spec.exported.type === 'Identifier' &&
          spec.exported.name === 'nodes' &&
          spec.local.type === 'Identifier'
        )
          name = spec.local.name
      }
    } else if (stmt.type === 'VariableDeclaration' && stmt.kind === 'const') {
      for (const decl of stmt.declarations) {
        if (decl.id.type !== 'Identifier' || !decl.init || !staticValue(decl.init))
          throw Error('WeGame 天赋模块包含动态表达式')
        if (decl.init.type === 'ObjectExpression') objects.set(decl.id.name, decl.init)
      }
    } else throw Error('WeGame 天赋模块包含动态语句')
  }
  const nodes = name && objects.get(name)
  if (!nodes) throw Error('WeGame 未找到静态主树 nodes')
  const result: Nodes = Object.create(null)
  for (const [hash, node] of fields(nodes)) {
    if (node.type !== 'ObjectExpression') throw Error(`WeGame 天赋节点格式错误 ${hash}`)
    const row: Node = {}
    for (const [key, val] of fields(node)) {
      if (key !== 'id' && key !== 'skill' && key !== 'name') continue
      if (val.type !== 'Literal') throw Error('天赋字段必须是字面量')
      if (key === 'skill' && typeof val.value === 'number') row.skill = val.value
      else if (key !== 'skill' && typeof val.value === 'string') row[key] = val.value
      else throw Error(`天赋字段类型错误 ${key}`)
    }
    result[hash] = row
  }
  return result
}

export function webNodes(body: string): Nodes {
  const data = JSON.parse(body).context?.data
  if (
    data?.tree !== 'Default' ||
    !data.nodes ||
    typeof data.nodes !== 'object' ||
    Array.isArray(data.nodes)
  )
    throw Error('官网未返回 Default 主树')
  return data.nodes
}

function matches(node: Node | undefined, hash: string, id: string) {
  return node?.id === id && node.skill === Number(hash)
}

export function officialNodes(ggg: { tree: string; nodes: Nodes }, web: Nodes) {
  if (ggg.tree !== 'Default') throw Error('GGG 导出不是 Default 主树')
  const ref: TitleRows = {}
  const ids = new Set<string>()
  for (const [hash, node] of Object.entries(ggg.nodes)) {
    if (!node.name) continue
    const { id, name } = node
    if (
      !/^\d+$/.test(hash) ||
      typeof id !== 'string' ||
      !id ||
      ids.has(id) ||
      !matches(node, hash, id) ||
      !matches(web[hash], hash, id) ||
      name !== web[hash]?.name ||
      typeof name !== 'string' ||
      !name.trim()
    )
      throw Error(`GGG 主树与英文官网无法核对 ${hash}`)
    ids.add(id)
    ref[hash] = [id, name, null]
  }
  if (!ids.size) throw Error('GGG 主树没有标题')
  return ref
}

export function projectTitles(ref: TitleRows, local: Nodes, meta: Snapshot['_meta']): Snapshot {
  const entries: TitleRows = {}
  for (const [hash, [id, en]] of Object.entries(ref)) {
    const node = local[hash]
    entries[hash] = [
      id,
      en,
      matches(node, hash, id) && typeof node?.name === 'string' ? node.name : null,
    ]
  }
  return { _meta: meta, entries }
}
