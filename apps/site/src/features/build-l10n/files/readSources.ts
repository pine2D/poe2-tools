import type { SourceFile } from '../translate/runTranslation'

let counter = 0
function nextId(): string {
  counter += 1
  return `source-${counter}`
}

export interface FileReadFailure {
  name: string
  error: string
}

export interface ReadFilesResult {
  sources: SourceFile[]
  failures: FileReadFailure[]
}

export async function readFiles(files: readonly File[]): Promise<SourceFile[]> {
  const sources: SourceFile[] = []
  for (const file of files) sources.push({ id: nextId(), name: file.name, text: await file.text() })
  return sources
}

/** 逐份读取所选文件：单份失去可读性时不丢弃同批已读出的其他文件，并收集失败清单供页面明示。 */
export async function readFilesSettled(
  files: readonly File[],
  origin: 'example' | 'user' = 'user',
): Promise<ReadFilesResult> {
  const sources: SourceFile[] = []
  const failures: FileReadFailure[] = []
  for (const file of files) {
    try {
      sources.push({ id: nextId(), name: file.name, text: await file.text(), origin })
    } catch (cause) {
      failures.push({
        name: file.name,
        error: cause instanceof Error && cause.message !== '' ? cause.message : String(cause),
      })
    }
  }
  return { sources, failures }
}

export function pastedSource(text: string, n: number): SourceFile {
  return { id: nextId(), name: `pasted-${n}.build`, text, origin: 'user' }
}
