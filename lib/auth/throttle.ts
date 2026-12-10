/**
 * 登录限速（内存实现，单实例适用）
 * --------------------------------
 * 同一个来源在窗口期内失败达到 max 次后，其余尝试一律拒绝，直到窗口滑过。
 * 状态只存在于进程内存里：重启即清零，多实例之间不共享——真正的暴力破解防护
 * 还应放在反向代理层（nginx limit_req / fail2ban），这里是应用层的兜底。
 */
export interface Throttle {
  /** 当前是否被拦截，以及还要等多久（秒） */
  check(key: string, now?: number): { blocked: boolean; retryAfterSec: number };
  /** 记一次失败 */
  fail(key: string, now?: number): void;
  /** 登录成功后清掉该来源的失败计数 */
  reset(key: string): void;
}

interface Bucket {
  fails: number;
  /** 窗口起点（第一次失败的时间） */
  since: number;
}

export function createThrottle(maxFails = 10, windowMs = 15 * 60 * 1000): Throttle {
  const buckets = new Map<string, Bucket>();
  return {
    check(key, now = Date.now()) {
      const bucket = buckets.get(key);
      if (!bucket) return { blocked: false, retryAfterSec: 0 };
      if (now - bucket.since >= windowMs) {
        buckets.delete(key);
        return { blocked: false, retryAfterSec: 0 };
      }
      return bucket.fails >= maxFails
        ? { blocked: true, retryAfterSec: Math.ceil((bucket.since + windowMs - now) / 1000) }
        : { blocked: false, retryAfterSec: 0 };
    },
    fail(key, now = Date.now()) {
      const bucket = buckets.get(key);
      if (!bucket || now - bucket.since >= windowMs) buckets.set(key, { fails: 1, since: now });
      else bucket.fails += 1;
    },
    reset(key) {
      buckets.delete(key);
    },
  };
}
