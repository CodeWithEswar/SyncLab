export type Comparator<T> = (a: T, b: T) => number;

/**
 * Generic binary min-heap priority queue.
 * - `peek()`: O(1)
 * - `insert()`: O(log n)
 * - `extract()`: O(log n)
 * - `size`: O(1)
 */
export class PriorityQueue<T> {
  private readonly heap: T[] = [];

  constructor(private readonly compare: Comparator<T>) {}

  public get size(): number {
    return this.heap.length;
  }

  public isEmpty(): boolean {
    return this.heap.length === 0;
  }

  public peek(): T | undefined {
    return this.heap[0];
  }

  public clear(): void {
    this.heap.length = 0;
  }

  public insert(value: T): void {
    this.heap.push(value);
    this.siftUp(this.heap.length - 1);
  }

  public extract(): T | undefined {
    if (this.heap.length === 0) return undefined;
    const min = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length > 0 && last !== undefined) {
      this.heap[0] = last;
      this.siftDown(0);
    }
    return min;
  }

  private siftUp(index: number): void {
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const currentItem = this.heap[i];
      const parentItem = this.heap[parent];
      if (currentItem === undefined || parentItem === undefined) break;
      if (this.compare(currentItem, parentItem) >= 0) break;
      this.heap[i] = parentItem;
      this.heap[parent] = currentItem;
      i = parent;
    }
  }

  private siftDown(index: number): void {
    let i = index;
    const length = this.heap.length;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;

      const smallestItem = this.heap[smallest];
      if (smallestItem === undefined) break;

      if (left < length) {
        const leftItem = this.heap[left];
        if (leftItem !== undefined && this.compare(leftItem, this.heap[smallest] as T) < 0) {
          smallest = left;
        }
      }

      if (right < length) {
        const rightItem = this.heap[right];
        if (rightItem !== undefined && this.compare(rightItem, this.heap[smallest] as T) < 0) {
          smallest = right;
        }
      }

      if (smallest === i) break;
      const tmp = this.heap[i] as T;
      this.heap[i] = this.heap[smallest] as T;
      this.heap[smallest] = tmp;
      i = smallest;
    }
  }
}
