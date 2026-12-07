import { useEffect, useRef } from "react";

export function AsciiLens() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current,
      host = canvas?.parentElement;
    if (!canvas || !host) return;
    const ctx = canvas.getContext("2d"),
      media = matchMedia(
        "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
      );
    if (!ctx) return;
    let frame = 0,
      x = 0,
      y = 0,
      aimX = 0,
      aimY = 0,
      active = false;
    const size = 180,
      radius = 80;
    const density = Math.min(devicePixelRatio, 2);
    canvas.width = size * density;
    canvas.height = size * density;
    ctx.scale(density, density);
    const letters = "BRUTE+0123456789SOL%";
    function draw(t: number) {
      if (!canvas || !ctx) return;
      x += (aimX - x) * 0.16;
      y += (aimY - y) * 0.16;
      canvas.style.transform =
        "translate3d(" + (x - size / 2) + "px," + (y - size / 2) + "px,0)";
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(size / 2, size / 2);
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(6,6,6,.9)";
      ctx.fill();
      ctx.font = "8px 'IBM Plex Mono',monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const rot = t * 0.00025;
      for (let row = -11; row <= 11; row++) {
        const lat = (row * Math.PI) / 24,
          ring = Math.cos(lat);
        for (let col = 0; col < 44; col++) {
          const lon = (col * Math.PI) / 22 + rot,
            depth = Math.cos(lon) * ring;
          if (depth <= 0) continue;
          const sx = Math.sin(lon) * ring * radius,
            sy = Math.sin(lat) * radius;
          const lum = Math.round(
            68 + 150 * (0.45 + 0.55 * depth) * (0.6 - 0.4 * Math.sin(lon)),
          );
          ctx.fillStyle = "rgb(" + lum + "," + lum + "," + lum + ")";
          ctx.fillText(
            letters[(col + row * row + Math.floor(t / 240)) % letters.length],
            sx,
            sy,
            Math.max(2, depth * 7),
          );
        }
      }
      ctx.restore();
      if (active) frame = requestAnimationFrame(draw);
    }
    function track(event: PointerEvent) {
      if (!host || !canvas || !media.matches || event.pointerType !== "mouse")
        return;
      const rect = host.getBoundingClientRect();
      aimX = event.clientX - rect.left;
      aimY = event.clientY - rect.top;
      if (!active) {
        active = true;
        x = aimX;
        y = aimY;
        canvas.style.opacity = "1";
        frame = requestAnimationFrame(draw);
      }
    }
    function leave() {
      active = false;
      cancelAnimationFrame(frame);
      if (canvas) canvas.style.opacity = "0";
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) leave();
    });
    observer.observe(host);
    host.addEventListener("pointermove", track);
    host.addEventListener("pointerleave", leave);
    media.addEventListener("change", leave);
    return () => {
      leave();
      observer.disconnect();
      host.removeEventListener("pointermove", track);
      host.removeEventListener("pointerleave", leave);
      media.removeEventListener("change", leave);
    };
  }, []);
  return <canvas className="bf-lens" aria-hidden="true" ref={ref} />;
}
