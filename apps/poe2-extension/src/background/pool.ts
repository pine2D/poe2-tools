import { EngineError } from '../guide/engines/openai'
import { MAX_RETRY_WAIT_MS } from '../guide/engines/retry'

interface Job {
  service: Service
  rank: () => number
  start: () => void
  reject: (err: EngineError) => void
}
// 同一个接口的划词与正文共同退避，切换服务后各自调整并发。总并发仍受用户设置约束。
class Service {
  running = 0
  limit = 3
  success = 0
  until = 0
  blocked: EngineError | undefined
}
export class Pool {
  private jobs: Job[] = []
  private running = 0
  private services = new Map<string, Service>()
  private timer?: ReturnType<typeof setTimeout>
  constructor(private maximum = 6) {}
  setMaximum(n: unknown) {
    this.maximum = typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 6 ? n : 6
    this.pump()
  }
  submit<T>(rank: () => number, run: () => Promise<T>, origin = ''): Promise<T> {
    const service = this.services.get(origin) ?? new Service()
    this.services.set(origin, service)
    return new Promise((resolve, reject) => {
      this.jobs.push({
        service,
        rank,
        reject,
        start: () => {
          this.running++
          service.running++
          const started = Date.now()
          void run()
            .then(
              (value) => {
                // 只统计实际完成的批次。慢请求不占用下一轮的并发增长名额。
                if (value !== false && Date.now() >= service.until) {
                  if (Date.now() - started >= 20000) {
                    service.limit = Math.max(1, service.limit - 1)
                    service.success = 0
                  } else if (++service.success >= Math.max(2, service.limit)) {
                    service.limit = Math.min(this.maximum, service.limit + 1)
                    service.success = 0
                  }
                }
                resolve(value)
              },
              (err) => {
                if (err instanceof EngineError && ['timeout', 'network'].includes(err.kind)) {
                  service.limit = Math.max(1, Math.floor(service.limit / 2))
                  service.success = 0
                } else if (err instanceof EngineError && ['rate', 'server'].includes(err.kind)) {
                  service.success = 0
                  // 同一批并发的限流只降一次。超长等待直接退回，不能锁住其他标签页。
                  if (Date.now() >= service.until) {
                    service.limit = Math.max(1, Math.floor(service.limit / 2))
                    service.blocked = undefined
                  }
                  const wait = Math.max(1000, err.retryAfterMs ?? 1500)
                  if (wait > MAX_RETRY_WAIT_MS) service.blocked = err
                  service.until = Math.max(
                    service.until,
                    Date.now() + Math.min(wait, MAX_RETRY_WAIT_MS),
                  )
                }
                reject(err)
              },
            )
            .finally(() => {
              this.running--
              service.running--
              this.pump()
            })
        },
      })
      this.pump()
    })
  }
  private pump() {
    clearTimeout(this.timer)
    if (!this.jobs.length) return
    const now = Date.now()
    let wake = Infinity
    this.jobs.sort((a, b) => a.rank() - b.rank())
    for (let i = 0; i < this.jobs.length; ) {
      const job = this.jobs[i]
      if (!job) break
      const s = job.service
      if (s.until > now && s.blocked) {
        this.jobs.splice(i, 1)
        job.reject(s.blocked)
      } else if (s.until > now || this.running >= this.maximum || s.running >= s.limit) {
        if (s.until > now) wake = Math.min(wake, s.until)
        i++
      } else {
        this.jobs.splice(i, 1)
        job.start()
      }
    }
    if (wake !== Infinity) this.timer = setTimeout(() => this.pump(), wake - now)
  }
}
export const pool = new Pool()
