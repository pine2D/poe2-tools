// 解析 text/event-stream：按空行分事件，只取 data: 行。
export async function readSse(
  body: ReadableStream<Uint8Array>,
  onData: (data: string) => void,
): Promise<boolean> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const flush = (event: string) => {
    // 同一事件可包含多行 data，按规范拼成完整数据后再交给 JSON 解析器。
    const data = event
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')
      .trim()
    if (data === '[DONE]') return true
    if (data) onData(data)
    return false
  }
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n')
      for (let at = buffer.indexOf('\n\n'); at >= 0; at = buffer.indexOf('\n\n')) {
        if (flush(buffer.slice(0, at))) return true
        buffer = buffer.slice(at + 2)
      }
    }
    return flush(buffer)
  } finally {
    // DONE 或服务在流中报错时都要放开仍保持连接的响应。
    void reader.cancel().catch(() => {})
  }
}
