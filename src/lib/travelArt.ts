import { ease, travelSteps } from './journey';
import type { YearStats } from './types';

export const compassPoints = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ');
const tau = 2 * Math.PI;

// Canvas 坐标以球心为原点，宽度为 1，和视频共用同一套路径。
export function drawTravel(c: CanvasRenderingContext2D, stats: YearStats, step: number, dark: boolean, width: number) {
  if (!stats.travel) return;
  const { mileage, rose } = travelSteps(stats);
  const miles = mileage < 0 ? 0 : ease(1 - Math.abs(step - mileage));
  const bloom = rose < 0 ? 0 : ease(1 - Math.abs(step - rose));
  if (!miles && !bloom) return;
  const counts = stats.travel.bearings;
  const peak = Math.max(...counts);
  const px = 1 / Math.max(1, width);
  const ink = dark ? '#dbebff' : '#203754';
  const gold = dark ? '#ffbf56' : '#d96108';
  const blue = dark ? '#4adbff' : '#0062db';
  const guide = dark ? '#84caff52' : '#31609f47';
  function ring(r: number, color: string, weight = 1, span = tau) {
    c.beginPath();
    c.arc(0,0,r,-Math.PI/2,span-Math.PI/2);
    c.strokeStyle = color;
    c.lineWidth = weight*px;
    c.stroke();
  }
  c.save();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const r = .412 + .023*bloom;
  c.globalAlpha = Math.min(1, miles + bloom);
  ring(r,guide);
  for (let i=0; i<128; i++) {
    const major = i%8 === 0;
    c.beginPath();
    c.moveTo(0,-r);
    c.lineTo(0,-r+(major ? .014 : .006));
    c.lineWidth = (major ? 1.6 : .85)*px;
    c.strokeStyle = major ? ink : guide;
    c.stroke();
    c.rotate(tau/128);
  }
  if (miles) {
    const sweep = ease(step - mileage + 1);
    c.globalAlpha = miles;
    ring(r-.023, guide);
    ring(r-.023, blue, 2, tau*sweep);
    c.save();
    c.rotate(tau*sweep);
    c.shadowColor = gold;
    c.shadowBlur = 10;
    c.beginPath();
    c.arc(0, .023-r, 4*px, 0, tau);
    c.fillStyle = gold;
    c.fill();
    c.restore();
  }
  if (bloom && peak) {
    const base = .239 + .128 * (1 - bloom);
    c.globalAlpha = bloom;
    ring(base, guide);
    c.setLineDash([2*px,4*px]);
    for (let j=1;j<=3;j++) ring(base+j*(.404-base)/3, guide);
    c.setLineDash([]);
    for (let i=0; i<16; i++) {
      const a = i*tau/16;
      const best = counts[i] === peak;
      const grow = ease((step - rose + .93 - i*.022)/.6) * (1-ease(step-rose));
      // 扇区面积与次数成比例，空扇区不画。
      const tip = Math.sqrt(base**2 + (.404**2 - base**2)*counts[i]/peak*grow);
      if (tip > base) {
        c.save();
        c.rotate(a-Math.PI/2);
        const fill = c.createLinearGradient(base,0,tip,0);
        const tint = best ? gold : blue;
        fill.addColorStop(0,tint+'44');
        fill.addColorStop(1,tint+'e8');
        c.fillStyle = fill;
        c.beginPath();
        c.arc(0,0,base,-.17,.17);
        c.arc(0,0,tip,.17,-.17,true);
        c.closePath();
        c.fill();
        c.strokeStyle = tint;
        c.lineWidth = 1.5*px;
        c.beginPath();
        c.arc(0,0,tip,-.17,.17);
        c.stroke();
        c.restore();
      }
      if (best && grow > .05) {
        c.save();
        c.rotate(a);
        c.globalAlpha = bloom * grow;
        c.strokeStyle = gold;
        c.lineWidth = 1.6*px;
        c.setLineDash([2*px, 4*px]);
        c.beginPath();
        c.moveTo(0, -.016);
        c.lineTo(0, -base);
        c.stroke();
        c.fillStyle = gold;
        c.beginPath();
        c.moveTo(0,-base);
        c.lineTo(-.009,-base+.025);
        c.lineTo(.009,-base+.025);
        c.fill();
        c.restore();
      }
      if (width > 300 || i%2 === 0 || best) {
        c.font = (i%4 === 0 || best ? '700 ' : '500 ') + Math.max(10*px, i%4 === 0 ? .032 : .023) + 'px system-ui';
        c.fillStyle = best ? gold : ink;
        c.fillText(compassPoints[i], .462*Math.sin(a), -.462*Math.cos(a));
      }
    }
  }
  c.restore();
}
