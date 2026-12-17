/**
 * 光晕的一次性触发总线。
 *
 * 只有一处点火：引导页点「进入 Bento」。那一帧之后页面才换成总结页，
 * 所以用模块级的一个回调，而不是往 store 里塞新状态 —— 既不改变页面
 * 自己做的事，也不用为一个纯装饰层去扩公共类型。
 */

type Listener = () => void;

const listeners = new Set<Listener>();

/** 请求一次光晕。没有监听者时什么也不做。 */
export function fireHalo() {
  for (const fn of listeners) fn();
}

/** 订阅；返回取消订阅的函数。 */
export function onHalo(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
