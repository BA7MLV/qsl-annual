// 坐标按地球画布宽度归一化。网页和视频用同一条飞行路径。
export function drawCooBird(ctx: CanvasRenderingContext2D, seconds: number) {
  const phase = (seconds / 8 + .17) % 1;
  const angle = phase * Math.PI * 2;
  const depth = Math.sin(angle);
  // 从球面前方飞过，再绕到背面。球缘保留一小段转身的空间。
  if (depth < -.54) return;
  const scale = .00105 * (1 + depth * .25);
  const flap = Math.sin(seconds * 17) * .82;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, (depth + .54) * 6);
  ctx.translate(-.445 * Math.cos(angle), -.24 + depth * .12 + .012 * Math.cos(angle * 5));
  ctx.scale(scale * (depth < 0 ? -1 : 1), scale);
  ctx.rotate(.16 * Math.cos(angle));
  const paint = (shape: string, color: string) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(shape));
  };
  ctx.save();
  ctx.rotate(-flap * .55);
  paint('M-5 1Q-15 -28 -33 -31Q-28 -5 -5 7Z', '#2864aa');
  ctx.restore();
  paint('M-9 -3L-41 -9L-32 1L-38 6L-10 9Z', '#3179c5');
  paint('M-26 -2Q-8 -4 5 -15C12 -25 31 -20 28 -5C26 23 -10 24 -26 -2Z', '#49b5ec');
  paint('M-16 7Q-1 14 11 1Q18 -5 27 -3C21 19 1 24 -16 7Z', '#effaff');
  paint('M27 -10L39 -5L27 -1Z', '#ffa32e');
  paint('M16 -11a3.3 3.3 0 1 0 6.6 0a3.3 3.3 0 1 0 -6.6 0', '#102844');
  paint('M19 -12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0', 'white');
  ctx.rotate(flap);
  paint('M6 3Q-4 -15 -31 -17Q-26 -6 -20 -5L-26 -5Q-17 14 6 3Z', '#246bd1');
  paint('M-24 -13Q-12 -10 0 1Q-15 -4 -24 -13Z', '#74caff');
  ctx.restore();
}
