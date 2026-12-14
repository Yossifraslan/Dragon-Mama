// Small motion helpers: interruptible springs that keep their velocity.
window.Fluid = (() => {
  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  // damping 1 = no overshoot; response = roughly how fast it arrives, in seconds.
  function spring({ from = 0, damping = 1, response = 0.35, precision = 0.1, onUpdate }) {
    let x = from;
    let v = 0;
    let target = from;
    let frame = 0;
    let last = 0;
    let done = null;

    function finish() {
      cancelAnimationFrame(frame);
      frame = 0;
      x = target;
      v = 0;
      onUpdate(x);
      const callback = done;
      done = null;
      if (callback) callback();
    }

    function step(now) {
      const w = (2 * Math.PI) / response;
      let dt = Math.min(Math.max(now - last, 0) / 1000, 0.064);
      last = now;
      while (dt > 0) {
        const h = Math.min(dt, 1 / 240);
        v += (-w * w * (x - target) - 2 * damping * w * v) * h;
        x += v * h;
        dt -= h;
      }
      if (Math.abs(x - target) < precision && Math.abs(v) < precision * 10) return finish();
      onUpdate(x);
      frame = requestAnimationFrame(step);
    }

    return {
      // Re-targeting mid-flight continues from the live value and velocity.
      to(next, { velocity, onRest } = {}) {
        target = next;
        done = onRest || null;
        if (velocity !== undefined) v = velocity;
        if (reduceQuery.matches) return finish();
        if (!frame) {
          last = performance.now();
          frame = requestAnimationFrame(step);
        }
      },
      // Set the value directly (while a finger is driving it).
      jump(value) {
        cancelAnimationFrame(frame);
        frame = 0;
        done = null;
        x = target = value;
        v = 0;
        onUpdate(x);
      },
      get value() {
        return x;
      },
    };
  }

  // Velocity (px/s) from the last ~100ms of pointer movement.
  function tracker() {
    let points = [];
    return {
      add(p) {
        const now = performance.now();
        points.push([now, p]);
        points = points.filter(([time]) => now - time < 100);
      },
      velocity() {
        if (points.length < 2) return 0;
        const [t0, p0] = points[0];
        const [t1, p1] = points[points.length - 1];
        // A finger that stopped before lifting has no momentum
        if (performance.now() - t1 > 80 || t1 === t0) return 0;
        return ((p1 - p0) / (t1 - t0)) * 1000;
      },
    };
  }

  // How much further a flick would travel.
  const project = (velocity, rate = 0.998) => ((velocity / 1000) * rate) / (1 - rate);

  // Progressive resistance past a boundary.
  const rubberband = (over, size, c = 0.55) => (over * size * c) / (size + c * Math.abs(over));

  return {
    spring,
    tracker,
    project,
    rubberband,
    get reduced() {
      return reduceQuery.matches;
    },
  };
})();
