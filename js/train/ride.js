// js/train/ride.js (P3-16a): the ride state machine. Pure: no three, no DOM, no clock; time only moves through update(dt).
// Phases: idle -> choosing (at a stop, picking a destination) -> departing (short hold, cancelable) -> riding -> arrived -> idle (getOff).
// A multi-leg trip passes through intermediate stops without halting. Output is ONE mutable object (ride.out), rewritten in place:
//   {phase, stop (stop index at/near), dest, x, y, z, h (train heading, atan2(dx,dz)), seat {x,y,z,yaw}, timeLeft, total, legIndex}.
// Events via emit(name, payload): ride:board, ride:cancel, ride:depart, ride:arrive, ride:getoff.
export const PHASES = Object.freeze({ IDLE: "idle", CHOOSING: "choosing", DEPARTING: "departing", RIDING: "riding", ARRIVED: "arrived" });

export function createRide(route, { emit = () => {}, heightAt = null } = {}) {
  const cfg = { hold: 1.5, seatSide: 1.2, seatY: 1.5, ...route.cfg };
  const tmp = { x: 0, z: 0, h: 0 };
  const out = { phase: "idle", stop: -1, dest: -1, x: 0, y: 0, z: 0, h: 0, seat: { x: 0, y: 0, z: 0, yaw: 0 }, timeLeft: 0, total: 0, legIndex: 0, legId: -1, s: 0, rev: false };
  let steps = null, elapsed = 0, holdT = 0;

  function pose(x, z, h) {
    const y = (heightAt ? heightAt(x, z) : 0) + 0.15;
    out.x = x; out.y = y; out.z = z; out.h = h;
    // window seat on the right-hand side of travel (h = heading, right = (cos h, -sin h) in x,z)
    out.seat.x = x + Math.cos(h) * cfg.seatSide; out.seat.z = z - Math.sin(h) * cfg.seatSide; out.seat.y = y + cfg.seatY; out.seat.yaw = h;
  }
  function atStop(i, h = out.h) { const s = route.stops[i]; out.legId = -1; out.s = 0; out.rev = false; pose(s.x, s.z, h); }
  function place() {
    // locate the leg for `elapsed`
    let t = elapsed, i = 0;
    while (i < steps.length - 1 && t >= route.legs[steps[i].leg].duration) { t -= route.legs[steps[i].leg].duration; i++; }
    const e = steps[i], L = route.legs[e.leg];
    const f = Math.min(1, t / L.duration);
    route.sampleLeg(e.leg, f * L.length, e.rev, tmp);
    out.legIndex = i; out.legId = e.leg; out.s = f * L.length; out.rev = e.rev; pose(tmp.x, tmp.z, tmp.h);
    out.timeLeft = Math.max(0, out.total - elapsed);
  }
  function arrive() {
    elapsed = out.total; place(); out.timeLeft = 0;
    out.phase = "arrived"; out.stop = out.dest;
    emit("ride:arrive", { stop: out.dest });
  }
  function reset() { out.phase = "idle"; out.stop = -1; out.dest = -1; out.timeLeft = 0; out.total = 0; out.legIndex = 0; steps = null; elapsed = 0; holdT = 0; }

  return {
    out,
    /** Board at stop index (or id); heading h (atan2(dx,dz)) of the waiting train. Returns false if not idle. */
    board(stop, h) {
      const i = typeof stop === "string" ? route.stopIndex(stop) : stop;
      if (out.phase !== "idle" || i == null || !route.stops[i]) return false;
      reset(); out.phase = "choosing"; out.stop = i; atStop(i, Number.isFinite(h) ? h : out.h);
      emit("ride:board", { stop: i });
      return true;
    },
    destinations() { return out.phase === "choosing" ? route.reachable(out.stop) : []; },
    /** Pick a destination (index or id); begins the departure hold. */
    choose(dest) {
      const d = typeof dest === "string" ? route.stopIndex(dest) : dest;
      if (out.phase !== "choosing" || d == null || d === out.stop) return false;
      const plan = route.planTrip(out.stop, d);
      if (!plan) return false;
      route.sampleLeg(plan[0].leg, 0, plan[0].rev, tmp); atStop(out.stop, tmp.h); // the train faces the way it will go
      steps = plan; out.dest = d; elapsed = 0; holdT = 0; out.total = 0;
      for (const e of plan) out.total += route.legs[e.leg].duration;
      out.timeLeft = out.total; out.phase = "departing";
      return true;
    },
    /** Escape / leave before the train moves: back to idle. */
    cancel() {
      if (out.phase !== "choosing" && out.phase !== "departing") return false;
      const stop = out.stop; reset(); emit("ride:cancel", { stop }); return true;
    },
    /** Jump to the arrival of the current trip. */
    skip() {
      if (out.phase !== "riding" && out.phase !== "departing") return false;
      arrive(); return true;
    },
    /** Step off at the destination platform. */
    getOff() {
      if (out.phase !== "arrived") return false;
      const stop = out.dest; reset(); emit("ride:getoff", { stop }); return true;
    },
    update(dt) {
      if (out.phase === "departing") {
        holdT += dt;
        if (holdT < cfg.hold) return out;
        dt = holdT - cfg.hold; out.phase = "riding"; emit("ride:depart", { from: out.stop, to: out.dest });
      }
      if (out.phase === "riding") {
        elapsed += dt;
        if (elapsed >= out.total) arrive(); else place();
      }
      return out;
    },
  };
}
