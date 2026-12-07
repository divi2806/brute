import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useInView, useReducedMotion, animate } from "motion/react";

export function pointerLight(event: PointerEvent<HTMLElement>) {
  const el = event.currentTarget,
    box = el.getBoundingClientRect();
  el.style.setProperty(
    "--mx",
    ((event.clientX - box.left) / box.width) * 100 + "%",
  );
  el.style.setProperty(
    "--my",
    ((event.clientY - box.top) / box.height) * 100 + "%",
  );
}

export function Loom({ landscape = false }: { landscape?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let animal: Uint8ClampedArray | undefined;
    let frame = 0,
      closed = false;
    function draw() {
      if (!el || !ctx || closed) return;
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      const density = Math.min(window.devicePixelRatio || 1, 1.5);
      el.width = Math.round(w * density);
      el.height = Math.round(h * density);
      ctx.scale(density, density);
      const pitch = Math.max(4.4, Math.min(9, w / 158));
      if (!landscape) {
        ctx.fillStyle = "#080808";
        ctx.fillRect(0, 0, w, h);
      }
      const ridge = (u: number) =>
        0.19 +
        0.14 * Math.sin(u * Math.PI * 1.5 + 0.1) -
        0.04 * Math.sin(u * 8.7);
      if (landscape) {
        for (let layer = 0; layer < 14; layer++) {
          ctx.beginPath();
          ctx.moveTo(0, h);
          const depth = layer * pitch * 0.42;
          for (let x = 0; x <= w + pitch; x += pitch) {
            ctx.lineTo(x, h * ridge(x / w) + depth);
          }
          ctx.lineTo(w, h);
          ctx.fillStyle = "rgba(15,15,15,.22)";
          ctx.fill();
        }
      }
      for (let y = pitch / 2; y < h; y += pitch) {
        for (let x = pitch / 2; x < w; x += pitch) {
          const u = x / w,
            v = y / h,
            edge = ridge(u);
          if (landscape && v < edge) continue;
          const wave = Math.sin(u * 8.4 + 1.25 * Math.sin(v * 4.6) + 1.5 * v);
          const ribbon = Math.cos(v * 8.2 - 2.5 * wave + u * 3.8);
          const streak = Math.sin(v * 13.5 - u * 9 + Math.cos(u * 7));
          const texture = 0.016 * Math.sin(x * 7 + y * 41);
          let value = Math.max(
            0,
            Math.min(
              1,
              0.29 + 0.38 * ribbon + 0.24 * wave + 0.09 * streak + texture,
            ),
          );
          if (landscape) {
            const height = v - edge;
            const fold =
              0.13 + 0.07 * Math.sin(u * 8.6 + 0.5) + 0.025 * Math.sin(u * 18);
            const second = 0.34 + 0.07 * Math.sin(u * 9 - 1.3);
            const crest = (center: number, spread: number) =>
              Math.exp(-Math.pow((height - center) / spread, 2));
            value = Math.max(
              0.08,
              0.22 +
                0.25 * value +
                0.48 * crest(fold, 0.035) +
                0.27 * crest(second, 0.065) -
                0.17 * crest(fold + 0.075, 0.06),
            );
            const bx = (u - 0.4) / 0.65,
              by = (v - 0.28) / 0.82;
            if (animal && bx >= 0 && bx < 1 && by >= 0 && by < 1) {
              const k = (Math.floor(by * 192) * 288 + Math.floor(bx * 288)) * 4;
              const light =
                (animal[k] * 0.299 +
                  animal[k + 1] * 0.587 +
                  animal[k + 2] * 0.114) /
                255;
              const blend = Math.min(
                1,
                bx * 8,
                (1 - bx) * 8,
                by * 10,
                (1 - by) * 8,
              );
              value +=
                blend *
                (Math.max(value * 0.48, Math.pow(light, 0.77) * 0.95) - value);
            }
            value *= Math.min(1, height * 19) * Math.min(1, (1 - v) * 6);
          }
          if (value < 0.035) continue;
          const ink = Math.round(76 + 169 * value);
          ctx.fillStyle = "rgb(" + ink + "," + ink + "," + ink + ")";
          ctx.beginPath();
          ctx.arc(
            x,
            y,
            pitch * (0.055 + 0.425 * Math.pow(value, 0.78)),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
    }
    function queue() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    }
    const observer = new ResizeObserver(queue);
    observer.observe(el);
    draw();
    if (landscape) {
      const image = new Image();
      image.onload = () => {
        if (closed) return;
        const sample = document.createElement("canvas");
        sample.width = 288;
        sample.height = 192;
        const context = sample.getContext("2d");
        if (!context) return;
        context.drawImage(image, 0, 0, 288, 192);
        animal = context.getImageData(0, 0, 288, 192).data;
        queue();
      };
      image.src = "/images/brute-bull.jpg";
    }
    return () => {
      closed = true;
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [landscape]);
  return <canvas ref={ref} className="bf-loom" aria-hidden="true" />;
}

export function Counter({
  value,
  format,
}: {
  value: number;
  format: (n: number) => string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const visible = useInView(ref),
    reduced = useReducedMotion(),
    current = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced) {
      el.textContent = format(value);
      current.current = value;
      return;
    }
    if (!visible) {
      current.current = 0;
      return;
    }
    const controls = animate(current.current, value, {
      duration: current.current === 0 ? 1.75 : 0.36,
      ease: [0.12, 0.75, 0.17, 1],
      onUpdate(n) {
        current.current = n;
        el.textContent = format(n);
      },
    });
    return () => controls.stop();
  }, [value, format, visible, reduced]);
  return (
    <span aria-label={format(value)}>
      <span ref={ref} aria-hidden="true">
        {format(value)}
      </span>
    </span>
  );
}

export function Cipher({ text, cycle }: { text: string; cycle: number }) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(text);
  useEffect(() => {
    if (reduced || !cycle) {
      setDisplay(text);
      return;
    }
    let frame = 0;
    const timer = setInterval(() => {
      frame++;
      const fixed = Math.floor(frame / 2);
      setDisplay(
        Array.from(text, (ch, i) =>
          i < fixed || ch === " "
            ? ch
            : "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ/+"[
                Math.floor(Math.random() * 38)
              ],
        ).join(""),
      );
      if (fixed >= text.length) clearInterval(timer);
    }, 34);
    return () => clearInterval(timer);
  }, [text, cycle, reduced]);
  return (
    <span aria-label={text}>
      <span aria-hidden="true">{display}</span>
    </span>
  );
}

export function Rolling({ children }: { children: string }) {
  return (
    <span className="bf-roll">
      <span>{children}</span>
      <span aria-hidden="true">{children}</span>
    </span>
  );
}
