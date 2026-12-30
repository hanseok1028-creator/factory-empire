/**
 * 저장소 어댑터 — localStorage / 메모리(테스트용) / 추후 DB 어댑터로 교체 가능한 경계.
 */
export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorageAdapter implements StorageAdapter {
  private map = new Map<string, string>();
  /** 선택: 용량 제한(문자 수) — 초과 시 실제 localStorage처럼 예외를 던진다 (테스트용) */
  constructor(private readonly maxChars: number = Infinity) {}
  getItem(key: string): string | null {
    const v = this.map.get(key);
    return v === undefined ? null : v;
  }
  setItem(key: string, value: string): void {
    const next = String(value);
    let total = next.length;
    for (const [k, v] of this.map) {
      if (k !== key) total += v.length + k.length;
    }
    if (total > this.maxChars) {
      const err = new Error("저장 공간이 가득 찼습니다 (QuotaExceededError)");
      err.name = "QuotaExceededError";
      throw err;
    }
    this.map.set(key, next);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  size(): number {
    return this.map.size;
  }
}

export class LocalStorageAdapter implements StorageAdapter {
  constructor(private readonly backing: Storage) {}
  getItem(key: string): string | null {
    try {
      return this.backing.getItem(key);
    } catch {
      return null;
    }
  }
  setItem(key: string, value: string): void {
    try {
      this.backing.setItem(key, value);
    } catch (e) {
      const name = e instanceof Error ? e.name : "StorageError";
      throw new Error(`브라우저 저장 공간이 부족하거나 저장이 차단되었습니다 (${name})`);
    }
  }
  removeItem(key: string): void {
    try {
      this.backing.removeItem(key);
    } catch {
      // 삭제 실패는 조용히 무시 (사생활 보호 모드 등)
    }
  }
}
