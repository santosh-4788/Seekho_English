/**
 * Colouring pages drawn in code (no image files): thick dark outlines on a 1000 × 700 canvas, so the paint bucket
 * fills each closed area. Original line art made for this portal.
 */
export interface ColouringPage { slug: string; title: string; hindi: string; emoji: string; draw: (c: CanvasRenderingContext2D) => void }

const pen = (c: CanvasRenderingContext2D, w = 9) => { c.strokeStyle = '#111827'; c.lineWidth = w; c.lineJoin = 'round'; c.lineCap = 'round'; c.setLineDash([]) }
const circle = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke() }
const ellipse = (c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); c.stroke() }
const poly = (c: CanvasRenderingContext2D, pts: [number, number][], close = true) => {
  c.beginPath(); c.moveTo(...pts[0]); for (const p of pts.slice(1)) c.lineTo(...p); if (close) c.closePath(); c.stroke()
}
const ground = (c: CanvasRenderingContext2D) => { pen(c, 7); c.beginPath(); c.moveTo(0, 620); c.bezierCurveTo(300, 590, 700, 650, 1000, 610); c.stroke() }

export const COLOURING_PAGES: ColouringPage[] = [
  {
    slug: 'apple', title: 'Apple', hindi: 'सेब', emoji: '🍎',
    draw: (c) => {
      pen(c)
      c.beginPath(); c.moveTo(500, 210)
      c.bezierCurveTo(390, 150, 250, 210, 260, 380); c.bezierCurveTo(270, 540, 400, 640, 500, 590)
      c.bezierCurveTo(600, 640, 730, 540, 740, 380); c.bezierCurveTo(750, 210, 610, 150, 500, 210); c.stroke()
      poly(c, [[500, 210], [490, 120]], false)
      c.beginPath(); c.moveTo(505, 150); c.bezierCurveTo(560, 90, 640, 110, 660, 140); c.bezierCurveTo(600, 180, 540, 170, 505, 150); c.stroke()
      ellipse(c, 360, 330, 30, 60, 0.3)
    },
  },
  {
    slug: 'house', title: 'House', hindi: 'घर', emoji: '🏠',
    draw: (c) => {
      ground(c); pen(c)
      poly(c, [[250, 330], [500, 130], [750, 330]])
      poly(c, [[290, 330], [710, 330], [710, 610], [290, 610]])
      poly(c, [[450, 610], [450, 470], [550, 470], [550, 610]])
      poly(c, [[330, 380], [420, 380], [420, 450], [330, 450]]); poly(c, [[375, 380], [375, 450]], false); poly(c, [[330, 415], [420, 415]], false)
      poly(c, [[580, 380], [670, 380], [670, 450], [580, 450]]); poly(c, [[625, 380], [625, 450]], false); poly(c, [[580, 415], [670, 415]], false)
      poly(c, [[620, 200], [620, 130], [670, 130], [670, 240]], false)
      circle(c, 850, 140, 60)
    },
  },
  {
    slug: 'fish', title: 'Fish', hindi: 'मछली', emoji: '🐟',
    draw: (c) => {
      pen(c)
      c.beginPath(); c.moveTo(220, 350); c.bezierCurveTo(330, 180, 600, 180, 690, 350); c.bezierCurveTo(600, 520, 330, 520, 220, 350); c.stroke()
      poly(c, [[690, 350], [830, 240], [800, 350], [830, 460]])
      circle(c, 320, 320, 26)
      c.beginPath(); c.moveTo(420, 230); c.bezierCurveTo(470, 160, 560, 170, 590, 250); c.stroke()
      c.beginPath(); c.moveTo(440, 270); c.bezierCurveTo(470, 330, 470, 380, 440, 440); c.stroke()
      c.beginPath(); c.moveTo(530, 260); c.bezierCurveTo(560, 330, 560, 380, 530, 450); c.stroke()
      circle(c, 160, 220, 22); circle(c, 130, 140, 14); circle(c, 900, 560, 30)
    },
  },
  {
    slug: 'sun', title: 'Sun', hindi: 'सूरज', emoji: '☀️',
    draw: (c) => {
      pen(c)
      circle(c, 500, 350, 150); circle(c, 450, 320, 18); circle(c, 550, 320, 18)
      c.beginPath(); c.arc(500, 370, 60, 0.2, Math.PI - 0.2); c.stroke()
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2, a1 = a - 0.12, a2 = a + 0.12
        poly(c, [[500 + Math.cos(a1) * 175, 350 + Math.sin(a1) * 175], [500 + Math.cos(a) * 290, 350 + Math.sin(a) * 290], [500 + Math.cos(a2) * 175, 350 + Math.sin(a2) * 175]])
      }
    },
  },
  {
    slug: 'flower', title: 'Flower', hindi: 'फूल', emoji: '🌸',
    draw: (c) => {
      ground(c); pen(c)
      c.beginPath(); c.moveTo(500, 330); c.bezierCurveTo(490, 450, 510, 520, 500, 615); c.stroke()
      c.beginPath(); c.moveTo(500, 500); c.bezierCurveTo(580, 430, 660, 450, 680, 470); c.bezierCurveTo(620, 520, 560, 520, 500, 500); c.stroke()
      c.beginPath(); c.moveTo(498, 550); c.bezierCurveTo(420, 480, 340, 500, 320, 520); c.bezierCurveTo(380, 570, 440, 570, 498, 550); c.stroke()
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ellipse(c, 500 + Math.cos(a) * 105, 230 + Math.sin(a) * 105, 75, 45, a) }
      circle(c, 500, 230, 55)
    },
  },
  {
    slug: 'butterfly', title: 'Butterfly', hindi: 'तितली', emoji: '🦋',
    draw: (c) => {
      pen(c)
      ellipse(c, 500, 360, 28, 170)
      c.beginPath(); c.moveTo(485, 200); c.bezierCurveTo(470, 140, 440, 110, 410, 100); c.stroke()
      c.beginPath(); c.moveTo(515, 200); c.bezierCurveTo(530, 140, 560, 110, 590, 100); c.stroke()
      ellipse(c, 330, 270, 160, 120, -0.4); ellipse(c, 670, 270, 160, 120, 0.4)
      ellipse(c, 360, 450, 110, 85, 0.4); ellipse(c, 640, 450, 110, 85, -0.4)
      circle(c, 300, 260, 45); circle(c, 700, 260, 45); circle(c, 360, 460, 30); circle(c, 640, 460, 30)
    },
  },
  {
    slug: 'car', title: 'Car', hindi: 'गाड़ी', emoji: '🚗',
    draw: (c) => {
      ground(c); pen(c)
      poly(c, [[170, 470], [170, 380], [300, 370], [390, 270], [630, 270], [730, 370], [840, 390], [840, 470]])
      poly(c, [[410, 290], [500, 290], [500, 370], [330, 370]]); poly(c, [[520, 290], [615, 290], [690, 370], [520, 370]])
      circle(c, 310, 480, 65); circle(c, 310, 480, 25); circle(c, 700, 480, 65); circle(c, 700, 480, 25)
      ellipse(c, 815, 410, 18, 12)
    },
  },
  {
    slug: 'tree', title: 'Tree', hindi: 'पेड़', emoji: '🌳',
    draw: (c) => {
      ground(c); pen(c)
      poly(c, [[460, 610], [470, 420], [530, 420], [540, 610]])
      c.beginPath(); c.moveTo(500, 430)
      c.bezierCurveTo(300, 470, 230, 330, 330, 260); c.bezierCurveTo(300, 140, 450, 80, 520, 130)
      c.bezierCurveTo(620, 70, 760, 160, 700, 270); c.bezierCurveTo(790, 350, 700, 480, 500, 430); c.stroke()
      circle(c, 400, 300, 22); circle(c, 560, 220, 22); circle(c, 620, 340, 22); circle(c, 480, 340, 22)
      circle(c, 160, 160, 50)
    },
  },
  {
    slug: 'star', title: 'Star', hindi: 'तारा', emoji: '⭐',
    draw: (c) => {
      pen(c)
      const pts: [number, number][] = []
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 120 : 280; const a = -Math.PI / 2 + (i * Math.PI) / 5; pts.push([500 + Math.cos(a) * r, 360 + Math.sin(a) * r]) }
      poly(c, pts)
      circle(c, 460, 340, 16); circle(c, 540, 340, 16); c.beginPath(); c.arc(500, 380, 35, 0.3, Math.PI - 0.3); c.stroke()
      for (const [x, y] of [[150, 150], [850, 160], [160, 560], [860, 560]] as [number, number][]) {
        const s: [number, number][] = []
        for (let i = 0; i < 10; i++) { const r = i % 2 ? 22 : 50; const a = -Math.PI / 2 + (i * Math.PI) / 5; s.push([x + Math.cos(a) * r, y + Math.sin(a) * r]) }
        poly(c, s)
      }
    },
  },
  {
    slug: 'balloons', title: 'Balloons', hindi: 'गुब्बारे', emoji: '🎈',
    draw: (c) => {
      pen(c)
      const b = (x: number, y: number) => { ellipse(c, x, y, 95, 120); poly(c, [[x - 14, y + 132], [x, y + 118], [x + 14, y + 132]]); c.beginPath(); c.moveTo(x, y + 132); c.bezierCurveTo(x - 30, y + 220, x + 30, y + 280, 500, 640); c.stroke() }
      b(330, 230); b(500, 180); b(670, 230)
    },
  },
]
