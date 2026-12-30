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
  getItem(key: string): string | null {
    const v = this.map.get(key);
    return v === undefined ? null : v;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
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
    this.backing.setItem(key, value);
  }
  removeItem(key: string): void {
    this.backing.removeItem(key);
  }
}
