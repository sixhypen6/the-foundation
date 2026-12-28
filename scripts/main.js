/* THE FOUNDATION - cast (formerly characters.js) and chapter (formerly mod.js) */
/* =========================================================
   RUNEGUN MOD · THE FOUNDATION — cast
   ---------------------------------------------------------
   The characters the continuation meets below the Singular, as
   playable wardens with their own sprites:

     SHREDDER      the void-saw hunter who keeps the undersides clear
     THE FOUNDER   the first one who fell in, who drove the pilings and
                   stayed under them so the bar would have a floor

   This section is pure cast: character packages, weapon maths, sprite
   art, cutscene silhouettes, and the line banks the chapter speaks.
   It does NOT register the chapter and does NOT put anyone in the
   Singular — the chapter below does both at the moment the story earns them.

   Both sections ship in scripts/main.js; the cast installs first via
   FOUNDATION_CHARS.install(ModAPI) and the chapter then arms itself.
   ========================================================= */
(function () {
  "use strict";

  const CAST = {
    shredder: {
      key: "shredder",
      char: "shredder",
      name: "SHREDDER",
      title: "THE VOID-SAW",
      glyph: "ᛃ",
      color: "#7a62bd",
      skin: "voidt",
      voice: 190,
      talk: [
        "Don't.",
        "You came out the front. Nobody comes out the front.",
        "This is under the bar. The pilings, the beams, the dark. And me.",
        "The barkeep pours for the ones who climb. I keep the ones under the boards from climbing back.",
        "Something's been scraping at the pilings since the Horizon went out. Listen. It's at him."
      ],
      bar: [
        "The saw doesn't like stairs. Too much echo.",
        "You went up. Most don't.",
        "If the floor scrapes again, I'll hear it before you do.",
        "Tell the barkeep the pilings are mine to keep."
      ],
      idle: "The saw turns slow when there's nothing to cut."
    },
    founder: {
      key: "founder",
      char: "founder",
      name: "THE FOUNDER",
      title: "THE KEYSTONE",
      glyph: "ᛟ",
      color: "#f2b36d",
      skin: "gilded",
      voice: 120,
      talk: [
        "You're standing on me. That isn't a metaphor.",
        "I drove the first piling. I put the bar on top of it. Then I went under to hold it.",
        "The thing you just killed had been eating my hands for eleven years.",
        "Go up. Tell him the floor's quiet. Tell him I'm still here.",
        "And when that door at the end of the bar opens — walk through it. Don't look back down."
      ],
      bar: [
        "The bar stands. That's enough."
      ],
      idle: "The floor holds."
    }
  };

  const SAW_VENOM_EVERY = 3;
  const SAW_VENOM_DESC = "The blade itself is poisoned. Every third bite on the same horror leaves a standing pool behind it.";
  const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* ---------- a player-shaped record the sprite can paint ---------- */
  function figure(key, x, y, aim) {
    const c = CAST[key];
    if (!c) return null;
    return {
      x, y, r: 13, char: c.char, skin: SKINS[c.skin] ? c.skin : "bone",
      gunSkin: null, pet: null, runes: {}, mods: key === "shredder" ? { sawReach: 76 } : {},
      aim: Number.isFinite(aim) ? aim : Math.PI / 2,
      kickT: 0, hp: 1, maxHp: 1, iframes: 0, veilT: 0, dashT: 0,
      dashCd: 0, dashCdBase: 1, fireT: 0, veilCdBase: 0, shield: 0, shieldMax: 0,
      downed: false, gone: false, voice: c.voice, sway: rnd(0, TAU)
    };
  }

  /* ---------- SHREDDER's weapon maths ---------- */
  function installSawMath() {
    /* SCATTER's pellet split is recovered by the blade */
    if (typeof RUNES !== "undefined" && RUNES.scatter && typeof RUNES.scatter.mod === "function") {
      const origScatter = RUNES.scatter.mod;
      RUNES.scatter.mod = function (m, n) {
        const before = m.dmg;
        origScatter.call(this, m, n);
        if (m.dmg !== before) m.scatterSplit = (m.scatterSplit || 1) * (m.dmg / before);
      };
    }
    if (typeof window.buildWeaponModsFrom === "function") {
      const origBuild = window.buildWeaponModsFrom;
      window.buildWeaponModsFrom = function (runes, char) {
        const m = origBuild.apply(this, arguments);
        if (char === "shredder") {
          const r = runes || {};
          const scatter = r.scatter || 0, pierce = r.pierce || 0, bounce = r.ricochet || 0;
          m.shredDmgMul = 1 + scatter * 0.1 + pierce * 0.1 + bounce * 0.1;
          m.sawReach = clampNum((CHARS.shredder.sawReach || 76) + (m.size - 4) * 1.5 +
            Math.max(0, m.speed - 540) * 0.1 + scatter * 60, 48, 220);
          m.dmg *= 1 + m.twin * 0.4;
          m.rate *= 1 + m.twin * 0.25;
          if (m.rate > 20) { m.dmg *= m.rate / 20; m.rate = 20; }
          m.rate = clampNum(m.rate, 0.8, 20);
          m.sawDmg = m.dmg / (m.scatterSplit || 1);
        }
        return m;
      };
    }
  }

  /* one poison pool — overlapping discs refresh instead of piling up */
  function dropSawVenomPool(x, y, venom, owner) {
    if (!(venom > 0)) return;
    let near = null;
    for (const pu of puddles) {
      if (pu.team === "p" && !pu.lava && !pu.vortex && !pu.phase && !pu.slime &&
          dist2(x, y, pu.x, pu.y) < (pu.r * 0.5) ** 2) { near = pu; break; }
    }
    if (near) {
      near.t = Math.min(near.t, 0.3); near.life = 4;
      near.r = Math.max(near.r, 26 + 14 * venom);
      near.dmg = Math.max(near.dmg, 3 + 2 * venom);
      return;
    }
    if (puddles.length < 140)
      puddles.push({ x, y, r: 26 + 14 * venom, t: 0, life: 4,
        team: "p", dmg: 3 + 2 * venom, color: "#7dff5e", tickMap: {}, owner });
  }

  function updateSaw(p, dt) {
    if (p.char !== "shredder") { p.sawHitTarget = null; return; }
    const m = p.mods;
    if (!m) return;
    p.sawHitTarget = null;
    if (Game.inSaloon) return;
    p.sawRot = (p.sawRot || 0) + dt * (28 + (m.rate - 8) * 4 + (m.speed / 540 - 1) * 10);
    if (p.downed || p.hp <= 0) return;

    const reach = m.sawReach || 76;
    const pull = m.homing ? Math.min(80, m.homing * 7) : 0;
    const hourStill = !!(Game.deep && Game.deep.stillT > 0);
    if (pull && !hourStill) {
      const grabR = Math.min(300, reach * 1.6), holdR = reach * 0.7;
      for (const e of enemies) {
        if (e.dead || e.ghost || e.spawnT > 0 || e.team === "p" || e.boss || e.buffed) continue;
        const d2 = dist2(p.x, p.y, e.x, e.y);
        if (d2 > grabR * grabR || d2 < holdR * holdR) continue;
        const a = angTo(e.x, e.y, p.x, p.y);
        e.x += Math.cos(a) * pull * dt;
        e.y += Math.sin(a) * pull * dt;
        if (particles.length < 360 && Math.random() < 0.02)
          particles.push({ x: e.x + rnd(-6, 6), y: e.y + rnd(-6, 6),
            vx: Math.cos(a) * 120, vy: Math.sin(a) * 120,
            t: 0, life: 0.2, r: rnd(1, 2), color: "#a99bd8" });
      }
    }

    let nearest = Infinity;
    for (const e of enemies) {
      if (e.dead || e.ghost || e.spawnT > 0 || e.team === "p") continue;
      const d = dist2(p.x, p.y, e.x, e.y);
      if (d < (reach + e.r) ** 2 && d < nearest) { nearest = d; p.sawHitTarget = e; }
    }

    let dAim = Math.abs(p.aim - (p.lastAim === undefined ? p.aim : p.lastAim));
    if (dAim > Math.PI) dAim = Math.abs(dAim - TAU);
    p.lastAim = p.aim;
    p.sawT = (p.sawT || 0) - (dt + Math.min(dAim, 0.4) * 0.4);
    if (p.sawT > 0) return;
    p.sawT = 0.1;

    const damage = (m.sawDmg || m.dmg) * (m.rate / 5) * (m.shredDmgMul || 1) *
      (1 + (m.meleeDmgMul || 0)) *
      (p.dashT > 0 ? 2.5 : 1);
    const venom = (typeof Net === "undefined" || Net.role !== "guest") ? (m.venom || 0) : 0;
    for (const e of enemies) {
      if (e.dead || e.ghost || e.spawnT > 0 || e.team === "p") continue;
      if (dist2(p.x, p.y, e.x, e.y) >= (reach + e.r) ** 2) continue;
      damageEnemy(e, damage, { owner: p, x: p.x, y: p.y, knock: m.knock * 0.4, melee: true });
      if (venom && !e.dead) {
        e.sawVenomBites = (e.sawVenomBites || 0) + 1;
        if (e.sawVenomBites >= SAW_VENOM_EVERY) {
          e.sawVenomBites = 0;
          dropSawVenomPool(e.x, e.y, venom, p);
        }
      }
      if (particles.length < 480) particles.push({
        x: (p.x + e.x) / 2, y: (p.y + e.y) / 2,
        vx: rnd(-120, 120), vy: rnd(-120, 120),
        t: 0, life: 0.12, r: rnd(1.5, 3), color: "#fff3c8" });
    }
    if (p.sawHitTarget && p.sawHitTarget.dead) {
      p.sawHitTarget = null;
      nearest = Infinity;
      for (const e of enemies) {
        if (e.dead || e.ghost || e.spawnT > 0 || e.team === "p") continue;
        const d = dist2(p.x, p.y, e.x, e.y);
        if (d < (reach + e.r) ** 2 && d < nearest) { nearest = d; p.sawHitTarget = e; }
      }
    }
  }

  function installSawCombat() {
    if (typeof window.fireWeapon === "function") {
      const origFire = window.fireWeapon;
      window.fireWeapon = function (p, inp, dt) {
        if (!p || p.char !== "shredder") return origFire.apply(this, arguments);
        const m = p.mods || (p.mods = buildWeaponModsFrom(p.runes || {}, p.char));
        p.fireT -= dt;
        if (inp.touchMode && inp.aimMode !== "auto" && inp.aiming)
          p.aim = Math.atan2(inp.aimY, inp.aimX);
        if (Game.inSaloon) {
          if (inp.mouseDown || (inp.touchMode && inp.aiming)) {
            if (typeof saloonHolster === "function") saloonHolster(p);
          }
          updateSaw(p, dt);
          return;
        }
        updateSaw(p, dt);
        if (p.fireT > 0) return;
        let target = p.sawHitTarget;
        if (!target || target.dead || target.team === "p") target = null;
        if (!target) return;
        const jamMul = (typeof curseActive === "function" && curseActive(p, "jam")) ? 0.5 : 1;
        p.fireT = 1 / (m.rate * jamMul);
        const aimAt = p.aim;
        spawnShot(p, p.x - Math.cos(aimAt) * 12, p.y - Math.sin(aimAt) * 12, aimAt, target);
        p.kickT = 0.07;
        Game.shake = Math.max(Game.shake, 1.5);
        if (typeof AudioFX !== "undefined") AudioFX.shoot();
        if (particles.length < 460) {
          const rim = (m.sawReach || 76) * 0.8;
          for (let k = 0; k < 3; k++) {
            const pa = aimAt + rnd(-0.45, 0.45);
            particles.push({ x: p.x + Math.cos(aimAt) * rim, y: p.y + Math.sin(aimAt) * rim,
              vx: Math.cos(pa) * rnd(80, 220), vy: Math.sin(pa) * rnd(80, 220),
              t: 0, life: rnd(0.12, 0.26), r: rnd(1.5, 3), color: pick(["#a99bd8", "#fff3c8", "#7a62bd"]) });
          }
        }
      };
    }

    if (typeof window.spawnShot === "function") {
      const origSpawn = window.spawnShot;
      window.spawnShot = function (p, x, y, baseAim, skip) {
        if (!p || p.char !== "shredder" || !p.mods) return origSpawn.apply(this, arguments);
        const m = p.mods;
        const before = bullets.length;
        const r = origSpawn.apply(this, arguments);
        const life = Math.max(1.5, (m.sawReach || 76) * 1.8 / Math.max(120, m.speed));
        for (let i = before; i < bullets.length; i++) {
          const b = bullets[i];
          b.r = 5 + m.size * 0.35;
          b.life = life;
          b.saw = true;
          if (!b.venom && !b.ember && !b.frost && !b.storm) b.shard = true;
        }
        return r;
      };
    }

    if (typeof window.updatePlayer === "function") {
      const origUpdate = window.updatePlayer;
      window.updatePlayer = function (p, inp, dt) {
        const wasDash = !!(p && p.char === "shredder" && p.dashT > 0);
        const r = origUpdate.apply(this, arguments);
        if (p && p.char === "shredder") {
          if (p.dashT > 0) {
            const extra = Math.max(0, (p.dashSpeed || 920) - 720);
            p.x += Math.cos(p.dashAng) * extra * dt;
            p.y += Math.sin(p.dashAng) * extra * dt;
            collideWorld(p);
          }
          if (wasDash && p.dashT <= 0) p.iframes = Math.max(p.iframes || 0, 0.45);
        }
        return r;
      };
    }
  }

  /* ---------- warden effects shared by both sprites ---------- */
  function drawWardenEffects(P, col) {
    const isLocal = P === localPlayer();
    if (isLocal && P.dashT <= 0) {
      const rr = P.r + 9;
      const cdFrac = P.dashCdBase > 0 ? clampNum(P.dashCd / P.dashCdBase, 0, 1) : 0;
      if (cdFrac > 0) {
        cx.globalAlpha = 0.25; cx.strokeStyle = "#5ee6ff"; cx.lineWidth = 3;
        cx.beginPath(); cx.arc(P.x, P.y, rr, 0, TAU); cx.stroke();
        cx.globalAlpha = 0.95; cx.lineWidth = 3; cx.lineCap = "round";
        cx.beginPath(); cx.arc(P.x, P.y, rr, -Math.PI / 2, -Math.PI / 2 + (1 - cdFrac) * TAU); cx.stroke();
        cx.lineCap = "butt";
        cx.globalAlpha = 0.6; cx.fillStyle = "#5ee6ff"; cx.font = "bold 8px monospace"; cx.textAlign = "center";
        cx.fillText("RELOAD", P.x, P.y + rr + 10);
      }
      cx.globalAlpha = 1;
    }
    if (P.shield > 0) {
      const rr = P.r + 15;
      const pulse = 0.55 + 0.25 * Math.sin(Game.time * 5);
      cx.save();
      cx.shadowColor = "#e0a86b"; cx.shadowBlur = 14;
      cx.globalAlpha = pulse; cx.strokeStyle = "#e0a86b"; cx.lineWidth = 2.5;
      cx.beginPath(); cx.arc(P.x, P.y, rr, 0, TAU); cx.stroke();
      cx.globalAlpha = pulse * 0.18; cx.fillStyle = "#e0a86b";
      cx.beginPath(); cx.arc(P.x, P.y, rr, 0, TAU); cx.fill();
      cx.shadowBlur = 8; cx.globalAlpha = 1; cx.fillStyle = "#ffe2b0";
      for (let i = 0; i < P.shield; i++) {
        const a = -Math.PI / 2 + i / Math.max(P.shieldMax, 1) * TAU + Game.time * 0.9;
        cx.beginPath(); cx.arc(P.x + Math.cos(a) * rr, P.y + Math.sin(a) * rr, 3.2, 0, TAU); cx.fill();
      }
      cx.restore();
    }
    if (P.mods && P.mods.timeField) {
      const R = P.mods.timeR;
      cx.save(); cx.translate(P.x, P.y);
      cx.globalAlpha = 0.08; cx.fillStyle = "#6be0d4";
      cx.beginPath(); cx.arc(0, 0, R, 0, TAU); cx.fill();
      cx.globalAlpha = 0.35 + 0.15 * Math.sin(Game.time * 2);
      cx.strokeStyle = "#6be0d4"; cx.lineWidth = 1.5; cx.setLineDash([3, 9]);
      cx.rotate(Game.time * 0.3);
      cx.beginPath(); cx.arc(0, 0, R, 0, TAU); cx.stroke();
      cx.setLineDash([]); cx.restore(); cx.globalAlpha = 1;
    }
    if (P.mods && P.mods.prickle) {
      const R = P.mods.prickleR, spikes = 22 + Math.round(P.mods.prickle * 6);
      cx.save(); cx.translate(P.x, P.y); cx.rotate(Game.time * 0.6);
      cx.strokeStyle = "#d6e85a"; cx.globalAlpha = 0.5 + 0.2 * Math.sin(Game.time * 5);
      cx.lineWidth = 1.5; cx.shadowColor = "#d6e85a"; cx.shadowBlur = 6;
      cx.beginPath();
      for (let k = 0; k < spikes; k++) {
        const a = k / spikes * TAU;
        cx.moveTo(Math.cos(a) * (R - 7), Math.sin(a) * (R - 7));
        cx.lineTo(Math.cos(a) * (R + 4), Math.sin(a) * (R + 4));
      }
      cx.stroke();
      cx.globalAlpha = 0.16;
      cx.beginPath(); cx.arc(0, 0, R, 0, TAU); cx.stroke();
      cx.restore(); cx.shadowBlur = 0; cx.globalAlpha = 1;
    }
  }

  /* ---------- SHREDDER sprite ---------- */
  function drawShredderWarden(P) {
    const isLocal = P === localPlayer();
    const blink = P.iframes > 0 && Math.floor(Game.time * 14) % 2 === 0;
    if (!blink && P.veilT > 0) {
      cx.globalAlpha = 0.3;
      cx.strokeStyle = "#5ee6ff"; cx.lineWidth = 2;
      cx.setLineDash([3, 7]);
      cx.beginPath(); cx.arc(P.x, P.y, P.r + 3 + Math.sin(Game.time * 22) * 2, 0, TAU); cx.stroke();
      cx.setLineDash([]); cx.globalAlpha = 1;
    }
    const col = P.dashT > 0 ? "#5ee6ff" : skinColorFor(P);
    const hpFrac = P.maxHp > 0 ? clampNum(P.hp / P.maxHp, 0, 1) : 1;
    cx.shadowColor = col; cx.shadowBlur = 14; cx.globalAlpha = 1;
    let tint = (typeof gunSkinColorFor === "function" && gunSkinColorFor(P)) || "#8a86a0";
    if (!P.gunSkin) {
      let most = 0;
      for (const id in P.runes) if (P.runes[id] > most) { most = P.runes[id]; tint = RUNES[id].color; }
    }
    const aim = P.aim;
    const kick = P.kickT > 0 ? (P.kickT / 0.09) * 3 : 0;
    const px = P.x - Math.cos(aim) * kick, py = P.y - Math.sin(aim) * kick;

    if (P.mods && P.mods.wrath > 0 && hpFrac < 0.3) {
      const rage = Math.min(1, P.mods.wrath * (1 - hpFrac));
      const pulse = 0.75 + 0.25 * Math.sin(Game.time * 9);
      const rr = P.r + 8 + 2 * Math.sin(Game.time * 9);
      cx.save();
      cx.shadowColor = "#ff3d2e"; cx.shadowBlur = 18;
      cx.fillStyle = "#ff3d2e"; cx.globalAlpha = (0.10 + 0.14 * rage) * pulse;
      cx.beginPath(); cx.arc(px, py, rr, 0, TAU); cx.fill();
      cx.strokeStyle = "#ff3d2e"; cx.lineWidth = 2.5; cx.globalAlpha = (0.35 + 0.45 * rage) * pulse;
      cx.beginPath(); cx.arc(px, py, rr, 0, TAU); cx.stroke();
      cx.restore();
      cx.shadowColor = col; cx.shadowBlur = 14; cx.globalAlpha = 1;
    }

    if (!blink && !(P.veilT > 0)) {
      const mods = P.mods || {};
      cx.save(); cx.translate(px, py);
      cx.fillStyle = col;
      cx.save();
      const sawR = mods.sawReach || (CHARS.shredder && CHARS.shredder.sawReach) || 76;
      cx.rotate(Game.inSaloon ? Game.time * 2.8 : (P.sawRot || 0));
      cx.strokeStyle = col; cx.lineWidth = 3;
      cx.beginPath(); cx.arc(0, 0, sawR * 0.65, 0, TAU); cx.stroke();
      cx.fillStyle = col;
      const teeth = 12;
      for (let i = 0; i < teeth; i++) {
        cx.rotate(TAU / teeth);
        cx.beginPath();
        cx.moveTo(sawR * 0.6, -3);
        cx.lineTo(sawR * 0.95, 0);
        cx.lineTo(sawR * 0.6, 3);
        cx.closePath(); cx.fill();
      }
      cx.restore();
      cx.rotate(aim);
      cx.beginPath();
      cx.moveTo(-10, -12); cx.lineTo(12, -8); cx.lineTo(12, 8); cx.lineTo(-10, 12);
      cx.closePath(); cx.fill();
      cx.fillStyle = "#0b0b14"; cx.fillRect(2, -3, 6, 6);
      cx.beginPath(); cx.arc(0, 0, 8, 0, TAU); cx.fill();
      cx.fillStyle = tint; cx.font = "bold 9px monospace";
      cx.textAlign = "center"; cx.textBaseline = "middle";
      cx.fillText("ᛃ", 0, 1);
      drawCracks(cx, hpFrac, 12);
      cx.restore();
      cx.shadowBlur = 0;
      cx.lineCap = "butt";
      cx.globalAlpha = 1;
    }

    /* its own effects: reload arc, shield, time field, thorns */
    drawWardenEffects(P, col);
  }

  /* ---------- THE FOUNDER sprite ---------- */
  function drawFounderWarden(P) {
    const blink = P.iframes > 0 && Math.floor(Game.time * 14) % 2 === 0;
    if (!blink && P.veilT > 0) {
      cx.globalAlpha = 0.3;
      cx.strokeStyle = "#5ee6ff"; cx.lineWidth = 2;
      cx.setLineDash([3, 7]);
      cx.beginPath(); cx.arc(P.x, P.y, P.r + 3 + Math.sin(Game.time * 22) * 2, 0, TAU); cx.stroke();
      cx.setLineDash([]); cx.globalAlpha = 1;
    }
    const col = P.dashT > 0 ? "#5ee6ff" : skinColorFor(P);
    const hpFrac = P.maxHp > 0 ? clampNum(P.hp / P.maxHp, 0, 1) : 1;
    const aim = P.aim;
    const kick = P.kickT > 0 ? (P.kickT / 0.09) * 4 : 0;
    const px = P.x - Math.cos(aim) * kick, py = P.y - Math.sin(aim) * kick;
    let tint = (typeof gunSkinColorFor === "function" && gunSkinColorFor(P)) || "#8a86a0";
    if (!P.gunSkin) {
      let most = 0;
      for (const id in P.runes) if (P.runes[id] > most) { most = P.runes[id]; tint = RUNES[id].color; }
    }
    cx.shadowColor = col; cx.shadowBlur = 16; cx.globalAlpha = 1;

    if (P.mods && P.mods.wrath > 0 && hpFrac < 0.3) {
      const rage = Math.min(1, P.mods.wrath * (1 - hpFrac));
      const pulse = 0.75 + 0.25 * Math.sin(Game.time * 9);
      const rr = P.r + 10 + 2 * Math.sin(Game.time * 9);
      cx.save();
      cx.shadowColor = "#ff3d2e"; cx.shadowBlur = 18;
      cx.fillStyle = "#ff3d2e"; cx.globalAlpha = (0.10 + 0.14 * rage) * pulse;
      cx.beginPath(); cx.arc(px, py, rr, 0, TAU); cx.fill();
      cx.strokeStyle = "#ff3d2e"; cx.lineWidth = 2.5; cx.globalAlpha = (0.35 + 0.45 * rage) * pulse;
      cx.beginPath(); cx.arc(px, py, rr, 0, TAU); cx.stroke();
      cx.restore();
      cx.shadowColor = col; cx.shadowBlur = 16; cx.globalAlpha = 1;
    }

    if (!blink && !(P.veilT > 0)) {
      cx.save(); cx.translate(px, py);
      /* the load-bearing beam: a broad slab laid across the shoulders */
      cx.save(); cx.rotate(aim);
      cx.fillStyle = "rgba(0,0,0,0.45)";
      cx.fillRect(-4, -17, 10, 34);
      cx.strokeStyle = col; cx.lineWidth = 2;
      cx.strokeRect(-4, -17, 10, 34);
      /* the body: squat, keystone-shaped */
      cx.fillStyle = col;
      cx.beginPath();
      cx.moveTo(-13, -12);
      cx.lineTo(9, -9);
      cx.lineTo(15, 0);
      cx.lineTo(9, 9);
      cx.lineTo(-13, 12);
      cx.closePath(); cx.fill();
      /* the keystone itself, glowing at the chest */
      cx.fillStyle = tint;
      cx.beginPath();
      cx.moveTo(1, -6); cx.lineTo(7, 0); cx.lineTo(1, 6); cx.lineTo(-5, 0);
      cx.closePath(); cx.fill();
      /* lantern-lit visor */
      cx.fillStyle = "#0b0b14"; cx.fillRect(7, -3, 7, 6);
      cx.fillStyle = "#ffd23d";
      cx.beginPath(); cx.arc(-8, -8, 1.8, 0, TAU); cx.fill();
      cx.beginPath(); cx.arc(-8, 8, 1.8, 0, TAU); cx.fill();
      drawCracks(cx, hpFrac, 14);
      cx.restore();
      /* a slow halo of chain-links and beam-nails, the floor he is holding */
      cx.globalAlpha = 0.35 + 0.1 * Math.sin(Game.time * 1.7);
      cx.strokeStyle = col; cx.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) {
        const a = Game.time * 0.5 + k / 3 * TAU;
        cx.beginPath();
        cx.arc(Math.cos(a) * (P.r + 13), Math.sin(a) * (P.r + 13), 3.5, 0, TAU);
        cx.stroke();
      }
      cx.globalAlpha = 1;
      cx.restore();
      cx.shadowBlur = 0;
      cx.globalAlpha = 1;
    }

    drawWardenEffects(P, col);
  }

  /* ---------- the cutscene silhouettes ---------- */
  function installCutsceneArt() {
    if (typeof window.cutDrawChar === "function") {
      const origCut = window.cutDrawChar;
      window.cutDrawChar = function (x, y, rot, sx, sy, col, alpha, flame, charType) {
        if (charType !== "shredder" && charType !== "founder") return origCut.apply(this, arguments);
        const gun = (typeof gunSkinColor === "function" && gunSkinColor()) || col;
        const now = (typeof performance !== "undefined" && performance.now ? performance.now() : 0) / 1000;
        cx.save();
        cx.translate(x, y); cx.rotate(rot); cx.scale(sx, sy);
        cx.globalAlpha = alpha;
        if (flame > 0) {
          const f = 14 + Math.random() * 12 * flame;
          cx.fillStyle = "#ffd23d"; cx.shadowColor = "#ff5e2e"; cx.shadowBlur = 14;
          cx.beginPath(); cx.moveTo(-11, -4); cx.lineTo(-11 - f, 0); cx.lineTo(-11, 4); cx.closePath(); cx.fill();
          cx.shadowBlur = 0;
        }
        if (charType === "shredder") {
          const sawR = 20;
          cx.fillStyle = col;
          cx.save(); cx.rotate(now * 7);
          cx.strokeStyle = gun; cx.lineWidth = 2.5;
          cx.beginPath(); cx.arc(0, 0, sawR * 0.62, 0, TAU); cx.stroke();
          cx.fillStyle = gun;
          for (let i = 0; i < 10; i++) {
            cx.rotate(TAU / 10);
            cx.beginPath(); cx.moveTo(sawR * 0.58, -2.5); cx.lineTo(sawR, 0); cx.lineTo(sawR * 0.58, 2.5); cx.closePath(); cx.fill();
          }
          cx.restore();
          cx.fillStyle = col;
          cx.beginPath(); cx.moveTo(-10, -12); cx.lineTo(12, -8); cx.lineTo(12, 8); cx.lineTo(-10, 12); cx.closePath(); cx.fill();
          cx.fillStyle = "#0a0a14"; cx.fillRect(2, -3, 6, 6);
          cx.beginPath(); cx.arc(0, 0, 8, 0, TAU); cx.fill();
          cx.fillStyle = col; cx.font = "bold 9px monospace"; cx.textAlign = "center"; cx.textBaseline = "middle";
          cx.fillText("ᛃ", 0, 1);
        } else {
          /* a doorframe of a body, carrying the floor on its back */
          cx.fillStyle = col;
          cx.fillRect(-9, -18, 7, 36);
          cx.beginPath();
          cx.moveTo(-11, -13); cx.lineTo(9, -10); cx.lineTo(14, 0); cx.lineTo(9, 10); cx.lineTo(-11, 13);
          cx.closePath(); cx.fill();
          cx.fillStyle = gun;
          cx.beginPath(); cx.moveTo(1, -6); cx.lineTo(6, 0); cx.lineTo(1, 6); cx.lineTo(-4, 0); cx.closePath(); cx.fill();
          cx.fillStyle = "#0a0a14"; cx.fillRect(6, -3, 6, 6);
          cx.fillStyle = col; cx.font = "bold 9px monospace"; cx.textAlign = "center"; cx.textBaseline = "middle";
          cx.fillText("ᛟ", 0, 1);
        }
        cx.restore();
        cx.globalAlpha = 1;
      };
    }
  }

  /* ---------- the held-runes readout ---------- */
  function installReadouts() {
    if (typeof window.runeStatLines === "function") {
      const origLines = window.runeStatLines;
      window.runeStatLines = function (p, id) {
        const L = origLines.apply(this, arguments);
        if (!p || p.char !== "shredder" || !(p.runes[id] > 0)) return L;
        const full = buildWeaponModsFrom(p.runes, p.char);
        const lessRunes = Object.assign({}, p.runes); delete lessRunes[id];
        const w = buildWeaponModsFrom(lessRunes, p.char);
        if (full.sawReach !== undefined && Math.abs(full.sawReach - w.sawReach) > 0.05) {
          const sd = full.sawReach - w.sawReach;
          L.push("SAW REACH " + (sd > 0 ? "+" : "\u2212") + Math.round(Math.abs(sd)));
        }
        if (full.shredDmgMul !== undefined && Math.abs(full.shredDmgMul - w.shredDmgMul) > 0.005)
          L.push("SAW DAMAGE " + (full.shredDmgMul / w.shredDmgMul >= 1 ? "+" : "\u2212") +
            Math.round(Math.abs(full.shredDmgMul / w.shredDmgMul - 1) * 100) + "%");
        if (full.sawReach !== undefined && full.homing !== w.homing)
          L.push("SAW PULL " + Math.round(Math.min(80, full.homing * 7)) + " px/s");
        if (id === "venom" && full.venom !== w.venom)
          L.push("THE BLADE PLANTS ONE EVERY " + SAW_VENOM_EVERY + " BITES ON THE SAME FOE");
        return L;
      };
    }

    if (typeof window.renderHeld === "function") {
      const origHeld = window.renderHeld;
      window.renderHeld = function (gunEl, gridEl) {
        const r = origHeld.apply(this, arguments);
        const p = typeof localPlayer === "function" ? localPlayer() : null;
        if (!p || p.char !== "shredder") return r;
        const m = buildWeaponModsFrom(p.runes, p.char);
        const el = document.getElementById(gunEl || "gunLine");
        if (el) el.innerHTML += " · SAW <span>" +
          Math.round((m.sawDmg || m.dmg) * (m.rate / 5) * (m.shredDmgMul || 1)) +
          "</span> · REACH <span>" + Math.round(m.sawReach) + "</span>";
        const grid = document.getElementById(gridEl || "heldGrid");
        if (grid) for (const card of grid.children) {
          const nm = card.querySelector(".nm");
          if (nm && nm.textContent === "VENOM") {
            const ds = card.querySelector(".ds");
            if (ds) ds.textContent = SAW_VENOM_DESC;
          }
        }
        return r;
      };
    }

    if (typeof window.renderRuneChoice === "function") {
      const origChoice = window.renderRuneChoice;
      window.renderRuneChoice = function () {
        const r = origChoice.apply(this, arguments);
        const ch = (typeof players !== "undefined" && players[Game.pendingPickupBy]) ||
          (typeof localPlayer === "function" ? localPlayer() : null);
        if (!ch || ch.char !== "shredder") return r;
        const cards = document.querySelectorAll("#rcCards .rc-rune-card");
        for (const card of cards) {
          const nm = card.querySelector(".rc-nm");
          if (nm && nm.textContent === "VENOM") {
            const ds = card.querySelector(".rc-ds");
            if (ds) ds.textContent = SAW_VENOM_DESC;
          }
        }
        return r;
      };
    }
  }

  function install(ModAPI) {
    if (window.__foundationCharsInstalled) return;
    window.__foundationCharsInstalled = true;

    ModAPI.registerPackage({
      characters: {
        shredder: {
          name: CAST.shredder.name, glyph: CAST.shredder.glyph, color: CAST.shredder.color, cost: 40000,
          desc: "80 vitality. Wields a whirling void-saw that grinds nearby horrors and launches rune-etched debris when you fire. Dashing makes the saw hit harder.",
          hp: 80, speed: 300, dashCd: 0.95, dashDur: 0.3, dashSpeed: 920,
          startRunes: 0, rerolls: 2,
          type: "hybrid",
          sawReach: 76,
          weaponBase: { dmg: 6, rate: 8, size: 4, count: 1 }
        },
        founder: {
          name: CAST.founder.name, glyph: CAST.founder.glyph, color: CAST.founder.color, cost: 52000,
          desc: "140 vitality. Slow, broad, and very hard to move. Every shot is a salvaged keystone — one heavy slug that punches clean through the first body it hits. The floor holds because he does.",
          hp: 140, speed: 215, dashCd: 1.35, dashDur: 0.26, dashSpeed: 760,
          startRunes: 0, rerolls: 2,
          weaponBase: { dmg: 38, rate: 1.15, size: 14, count: 1, knock: 180, pierce: 1 }
        }
      }
    });

    installSawMath();
    installSawCombat();
    installCutsceneArt();
    installReadouts();

    if (typeof window.drawWarden === "function") {
      const origDrawWarden = window.drawWarden;
      window.drawWarden = function (P) {
        if (!P || P.gone || P.downed) return origDrawWarden.apply(this, arguments);
        if (P.char === "shredder") { drawShredderWarden(P); return; }
        if (P.char === "founder") { drawFounderWarden(P); return; }
        return origDrawWarden.apply(this, arguments);
      };
    }

    /* a saved Shredder/Founder is restored after this mod adds the registry
       entry — base save loading runs before mods and discarded a char it did
       not recognise yet, so read the raw save and put the warden back */
    try {
      const known = k => k === "shredder" || k === "founder";
      if (Meta && known(Meta.char)) Meta.unlocked["char:" + Meta.char] = true;
      else {
        const raw = localStorage.getItem("runegun.meta.v2");
        if (raw) {
          const d = JSON.parse(raw) || {};
          if (known(d.char)) {
            Meta.char = d.char;
            Meta.unlocked["char:" + d.char] = true;
          }
        }
      }
    } catch (e) {}

    try { ModAPI.log("THE FOUNDATION cast armed — SHREDDER and THE FOUNDER are in the vault", "log"); } catch (e) {}
  }

  function drawFigure(key, x, y, aim) {
    const P = figure(key, x, y, aim);
    if (!P) return;
    if (key === "shredder") { P.sawRot = Game.time * 2.4; drawShredderWarden(P); }
    else if (key === "founder") drawFounderWarden(P);
  }

  window.FOUNDATION_CHARS = {
    cast: CAST,
    install,
    figure,
    drawFigure,
    isInstalled: () => !!window.__foundationCharsInstalled
  };
})();

/* =========================================================
   RUNEGUN MOD · THE FOUNDATION — the story after THE UNKNOWN
   ---------------------------------------------------------
   THE UNKNOWN falls, and the run no longer ends there. A way
   back opens in the dust; it leads to THE SINGULAR, where the
   barkeep finally has something to congratulate you for.

   Then the bar's right-hand portal is boarded up, the front
   doors swing open, and you walk out to see what the saloon
   has been standing on: THE FOUNDATION — the pilings, the
   beams and the dark under the floor. SHREDDER keeps it
   clear, and something has been scraping at the pilings
   since the Horizon went out. That is THE UNDERCROFT.
   Kill it, meet THE FOUNDER, and the bar is quiet again —
   except for the one door that opens at the end of the bar,
   which hands you back the game's own ending.

   THE FOUNDER holds the floor up. SHREDDER cuts what comes
   up through it. Both are playable, with their own sprites
   (characters.js).

   The whole chapter lives on Game.foundation and is cleared
   by a new run, so a retry never resumes mid-story. It plays
   once per save: after the final door, Meta.foundation.done
   sends later UNKNOWN kills straight back to the real ending.

   Side-floors only (sixhypen6/custom-floors is a declared
   dependency): the warden is a kind-1000+ side-floor, the
   loop, the deep floors and the void keep every index they
   ever had.
   ========================================================= */
(function () {
  "use strict";

  (function (ModAPI) {
    if (window.__foundationInstalled) return;

    /* ---------- the cast (first section of this same script) ---------- */
    const CH = window.FOUNDATION_CHARS;
    if (!CH || typeof CH.install !== "function") {
      console.error("[THE FOUNDATION] cast script is missing - the chapter is disabled");
      return;
    }

    /* the floor stands on the shared CUSTOM FLOORS framework: it owns the
       enemy-less rules (no waves, no ambushes) and the painters. Declared in
       `dependencies`, and enforced here so a disabled framework can never
       leave a half-installed chapter behind. */
    if (typeof ModAPI.registerCustomFloor !== "function" || !ModAPI.floorPainters) {
      console.error("[THE FOUNDATION] needs the CUSTOM FLOORS mod (sixhypen6/custom-floors) enabled. Chapter disabled.");
      try { ModAPI.log("THE FOUNDATION is missing its CUSTOM FLOORS dependency — enable CUSTOM FLOORS in MODS", "error"); } catch (e) {}
      return;
    }
    window.__foundationInstalled = true;
    /* Meta.foundation is a mod-owned top-level field; base metaLoad() ignores
       unknown fields, so register it with ModAPI so the one-shot "done" flag
       survives a reload. */
    if (typeof ModAPI.registerMetaField === "function") {
      ModAPI.registerMetaField("foundation", {
        default: null,
        validate: v => v === null || (typeof v === "object" && !Array.isArray(v))
      });
    }
    CH.install(ModAPI);
    const CAST = CH.cast;

    /* =========================================================
       CHAPTER STATE — Game.foundation, one object, cleared by resetRun
       ========================================================= */
    const STAGE = {
      RETURN: "return",     // THE UNKNOWN fell; the way back is open
      OUTSIDE: "outside",   // the saloon, front doors open, right portal boarded
      UNDER: "under",       // under the bar; SHREDDER
      SCRAPE: "scrape",     // the floor is moving under you
      FIGHT: "fight",       // THE UNDERCROFT
      FOUNDER: "founder",   // the warden is down; THE FOUNDER
      EXIT: "exit",         // the way back up stands open
      CLOSING: "closing",   // stepping up
      DONE: "done",         // the saloon, one last door
      ENDED: "ended"        // the ending has been handed back
    };

    function chapter() {
      if (!Game.foundation || typeof Game.foundation !== "object") {
        Game.foundation = {
          stage: null, t: 0, li: 0, bank: null, line: null,
          metShredder: false, shredderInBar: false, bossSpawned: false,
          exitOpen: false, doorsOpen: false, frontWall: null,
          saidA: false, saidB: false, nearDoor: false, pos: null,
          aimA: Math.PI / 2, aimB: Math.PI / 2
        };
      }
      return Game.foundation;
    }
    const stageIs = (F, ...names) => !!F && names.includes(F.stage);
    const chapterDone = () => !!(Meta && Meta.foundation && Meta.foundation.done);
    const soloOnly = () => !(typeof Net !== "undefined" && Net && Net.active);

    function markDone() {
      try {
        Meta.foundation = Object.assign({}, Meta.foundation || {}, { done: true });
        if (typeof metaSave === "function") metaSave();
      } catch (e) { console.warn("[THE FOUNDATION] could not record the finished chapter", e); }
    }

    /* =========================================================
       SPEECH — one line over a speaker's head, the saloon's style
       ========================================================= */
    function speakerPos(F, who) {
      if (Game.inSaloon && Game.saloon) return Game.saloon.keep;
      if (F.pos && F.pos[who]) return F.pos[who];
      return null;
    }
    function say(F, who, txt, life) {
      const pos = speakerPos(F, who);
      F.line = { who, txt: String(txt), t: 0, life: life || 3.6, x: pos ? pos.x : 0, y: pos ? pos.y : 0 };
      const voice = (CAST[who] && CAST[who].voice) || 200;
      try { AudioFX.murmur(voice, Math.min(9, 3 + Math.floor(String(txt).length / 7))); } catch (e) {}
    }
    function tickLine(F, dt) {
      if (!F.line) return;
      F.line.t += dt;
      if (F.line.t >= F.line.life) F.line = null;
    }
    /* [ E ] on a bank of lines: each press says the next one; the last press
       hands over to onDone() */
    function advanceBank(F, who, bank, onDone) {
      if (!F.bank || F.bank !== bank) { F.bank = bank; F.li = 0; }
      const txt = bank[F.li];
      F.li++;
      if (txt) say(F, who, txt, 3.8);
      if (F.li >= bank.length) {
        F.bank = null; F.li = 0;
        if (typeof onDone === "function") onDone();
        return true;
      }
      return false;
    }
    const bankOpen = F => !!(F.bank && F.li > 0);

    /* =========================================================
       THE FLOOR — under the bar: pilings, beams, earth
       ========================================================= */
    function cfHash(ix, iy) {
      const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453;
      return s - Math.floor(s);
    }
    function paintFoundation(g, env) {
      const T = 120;
      env.inWorld((gg, view) => {
        /* packed earth, cell by cell */
        for (let ix = Math.floor(view.x0 / T); ix * T < view.x1; ix++) {
          for (let iy = Math.floor(view.y0 / T); iy * T < view.y1; iy++) {
            const h = cfHash(ix, iy);
            if (h < 0.16) continue;
            gg.fillStyle = h < 0.55 ? "rgba(216,164,95,0.030)" : "rgba(0,0,0,0.20)";
            gg.fillRect(ix * T + 2, iy * T + 2, T - 4, T - 4);
          }
        }
        /* the beams the bar sits on: heavy timbers across the whole floor */
        for (let by = 240; by < MAP.h; by += 620) {
          gg.fillStyle = "rgba(16,10,6,0.55)";
          gg.fillRect(view.x0, by - 24, view.x1 - view.x0, 48);
          gg.fillStyle = "rgba(146,104,60,0.28)";
          gg.fillRect(view.x0, by - 24, view.x1 - view.x0, 5);
          gg.fillStyle = "rgba(0,0,0,0.35)";
          gg.fillRect(view.x0, by + 20, view.x1 - view.x0, 4);
          /* nails, one pair per stretch of beam */
          for (let nx = Math.floor(view.x0 / 190) * 190; nx < view.x1; nx += 190) {
            gg.fillStyle = "rgba(210,170,110,0.35)";
            gg.beginPath(); gg.arc(nx + 26, by - 6, 2.4, 0, TAU); gg.fill();
            gg.beginPath(); gg.arc(nx + 150, by + 6, 2.4, 0, TAU); gg.fill();
          }
        }
        /* the pilings: driven posts, older than the bar, wider than the room */
        for (let px = 210; px < MAP.w; px += 540) {
          gg.fillStyle = "rgba(22,14,9,0.62)";
          gg.fillRect(px - 26, view.y0, 52, view.y1 - view.y0);
          gg.fillStyle = "rgba(120,84,46,0.22)";
          gg.fillRect(px - 26, view.y0, 7, view.y1 - view.y0);
          gg.fillStyle = "rgba(0,0,0,0.30)";
          gg.fillRect(px + 20, view.y0, 6, view.y1 - view.y0);
          /* iron banding, every 300 down */
          for (let py = Math.floor(view.y0 / 300) * 300; py < view.y1; py += 300) {
            gg.fillStyle = "rgba(60,58,70,0.55)";
            gg.fillRect(px - 30, py, 60, 10);
            gg.fillStyle = "rgba(180,180,200,0.25)";
            gg.fillRect(px - 30, py, 60, 2);
          }
        }
      });
    }

    /* =========================================================
       THE UNDERCROFT — what scrapes at the Founder's pilings
       ========================================================= */
    function undercroftAI(b, dt) {
      const cf = ModAPI.customFloorByKind(b.kind);
      const P = (typeof nearestTarget === "function") ? nearestTarget(b.x, b.y)
              : (typeof nearestPlayer === "function") ? nearestPlayer(b.x, b.y) : null;
      if (!P) { b.vx = b.vy = 0; return; }

      /* phase gates at 66% / 33%: the thing under the floor stops pretending */
      const frac = b.maxHp > 0 ? b.hp / b.maxHp : 1;
      const np = Math.max(b.phase || 1, frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3);
      if (np !== b.phase) {
        b.phase = np; b.at = 0.8; b.atk = "idle";
        Game.shake = Math.max(Game.shake, 12);
        try { AudioFX.bossRoar(); } catch (e) {}
        const lines = (cf && cf.bossLines) || ["THE FOUNDATION BUCKLES", "THE UNDERCROFT TEARS LOOSE"];
        toast(lines[np - 2] || (cf ? cf.boss + " SHIFTS" : "THE FLOOR SHIFTS"));
        say(chapter(), "shredder", np === 2
          ? "It's pulling the pilings! Keep it off the post!"
          : "The boards are going! Whatever you've got, use it now!", 3.4);
      }

      const u = b.uc || (b.uc = { ringT: 2.2, fanT: 1.4, slamT: 4.6, chargeT: 7.5, spin: 0 });
      u.spin += dt * (0.5 + 0.22 * b.phase);
      const pace = 1 - (b.phase - 1) * 0.14;

      /* a ring of roof-fall: heavy, slow, and there is no gap you can dash through */
      u.ringT -= dt;
      if (u.ringT <= 0) {
        u.ringT = Math.max(1.7, 3.1 * pace);
        const n = 11 + (b.phase - 1) * 4;
        for (let k = 0; k < n; k++) {
          const a = u.spin + k / n * TAU;
          ebullets.push({ x: b.x + Math.cos(a) * (b.r + 6), y: b.y + Math.sin(a) * (b.r + 6),
            vx: Math.cos(a) * 215, vy: Math.sin(a) * 215, r: 9, dmg: 15, t: 0, color: "#c79a5a" });
        }
        try { AudioFX.shoot(); } catch (e) {}
      }

      /* splinters: a short aimed fan, always a hair behind your dash */
      u.fanT -= dt;
      if (u.fanT <= 0) {
        u.fanT = Math.max(0.85, 1.8 * pace);
        const base = angTo(b.x, b.y, P.x + (P.vx || 0) * 0.25, P.y + (P.vy || 0) * 0.25);
        const n = 5 + (b.phase >= 3 ? 2 : 0);
        for (let k = 0; k < n; k++) {
          const a = base + (k - (n - 1) / 2) * 0.15;
          ebullets.push({ x: b.x + Math.cos(a) * (b.r + 8), y: b.y + Math.sin(a) * (b.r + 8),
            vx: Math.cos(a) * 340, vy: Math.sin(a) * 340, r: 5, dmg: 10, t: 0, color: b.color });
        }
      }

      /* the slam: it puts a hand through the floor and the floor answers */
      u.slamT -= dt;
      if (u.slamT <= 0) {
        u.slamT = Math.max(3.4, 6.2 * pace);
        shockwaves.push({ x: b.x, y: b.y, r: b.r, max: 640, speed: 470, dmg: 22,
          hostile: true, hit: false, color: "#e0b06a", hitSet: new Set(), delay: 0.4 });
        floatText(b.x, b.y - b.r - 16, "BREAKING", "#e0b06a", 13);
        Game.shake = Math.max(Game.shake, 9);
        try { AudioFX.slam(); } catch (e) {}
      }

      /* a committed rush through the earth — it does not corner */
      u.chargeT -= dt;
      if (u.chargeT <= 0 && !(b.ucChargeT > 0)) {
        u.chargeT = Math.max(3.6, 7.5 * pace);
        b.ucChargeT = 0.5;
        b.ucChargeAng = angTo(b.x, b.y, P.x + (P.vx || 0) * 0.3, P.y + (P.vy || 0) * 0.3);
        floatText(b.x, b.y - b.r - 14, "COMING UP", "#e0b06a", 13);
      }
      if (b.ucChargeT > 0) {
        b.ucChargeT -= dt;
        b.vx = Math.cos(b.ucChargeAng || 0) * 540 * (b.slowMul || 1);
        b.vy = Math.sin(b.ucChargeAng || 0) * 540 * (b.slowMul || 1);
      } else {
        /* broad and slow: it walks you down, never backs up far */
        const dx = P.x - b.x, dy = P.y - b.y, d = Math.hypot(dx, dy) || 1;
        const ux = dx / d, uy = dy / d;
        const radial = d > 300 ? 1 : d < 200 ? -0.35 : 0.25;
        const strafe = Math.sin(Game.time * 0.5 + b.kind) * 0.25;
        const sp = (b.spd || 58) * (b.slowMul || 1);
        b.vx = (ux * radial - uy * strafe) * sp;
        b.vy = (uy * radial + ux * strafe) * sp;
      }

      /* the body itself: standing under it hurts */
      if (typeof contactHurt === "function") contactHurt(b, 2, 18);
      else for (const p of alivePlayers()) {
        if (dist2(b.x, b.y, p.x, p.y) < (b.r + p.r + 2) ** 2) hurtPlayer(p, 18, b);
      }
    }

    const FLOOR_UNDER = ModAPI.registerCustomFloor({
      id: "the-foundation",
      name: "THE FOUNDATION",
      boss: "THE UNDERCROFT",
      bossIntro: "THE UNDERCROFT COMES UP THROUGH THE BOARDS",
      bossLines: ["THE PILINGS BUCKLE", "THE UNDERCROFT TEARS ITSELF LOOSE"],
      enemies: false,
      portal: "off",
      chests: 0,
      floor: "#0d0a07", grid: "rgba(150,116,74,0.16)", wallGlow: "#d8a45f",
      line: "#2a1e13", rockA: "#241910", rockB: "#1d140c", rockTop: "#43301e",
      rocks: 18, hazards: 0,
      profile: { r: 56, hpMul: 1.45, spd: 58 },
      bossAI: undercroftAI,
      enterToast: "UNDER THE SINGULAR — THE PILINGS AND THE DARK",
      draw(g, env) { paintFoundation(g, env); },
      onEnter(cf) {
        const F = chapter();
        F.stage = STAGE.UNDER;
        F.t = 0; F.li = 0; F.bank = null; F.line = null;
        F.bossSpawned = false; F.exitOpen = false;
        F.pos = {
          shredder: { x: SEAL.x + 250, y: SEAL.y + 110 },
          founder: { x: SEAL.x - 175, y: SEAL.y + 95 }
        };
        SEAL.state = "spent";                 // no seal prompt down here: the story wakes it
        updateSeals();
        say(F, "shredder", "Stay off the beams. They're older than the bar and they know it.", 4.2);
      },
      onBossSpawn(b) {
        const F = chapter();
        F.bossSpawned = true;
        say(F, "shredder", "That's it. That's what's been scraping. Don't let it reach the post.", 3.4);
      },
      onBossDeath() {
        const F = chapter();
        F.stage = STAGE.FOUNDER;
        F.t = 0; F.li = 0; F.bank = null;
        say(F, "founder", "Enough. Enough. You cut it off me.", 4.4);
        try { updateSeals(); } catch (e) {}
      },
      onExit() {
        const F = Game.foundation;
        if (F) { F.line = null; F.bank = null; F.li = 0; }
      }
    });

    /* =========================================================
       THE SINGULAR — the three arrivals the chapter adds
       ========================================================= */
    const FRONT_GAP = { x: 1236, w: 128, y: 1330, h: 40 };

    function frontWallRock() {
      return MAP.rocks.find(r => r.sal === "wall" && r.y === 1330 && r.w > 1000) || null;
    }
    function openFrontDoors(F) {
      const wall = frontWallRock();
      if (!wall) return;
      F.frontWall = { x: wall.x, y: wall.y, w: wall.w, h: wall.h, tone: wall.tone, sal: "wall" };
      MAP.rocks.splice(MAP.rocks.indexOf(wall), 1);
      MAP.rocks.push(assignId({ x: 560, y: 1330, w: FRONT_GAP.x - 560, h: 40, tone: 0.5, sal: "wall" }));
      MAP.rocks.push(assignId({ x: FRONT_GAP.x + FRONT_GAP.w, y: 1330, w: 2040 - (FRONT_GAP.x + FRONT_GAP.w), h: 40, tone: 0.5, sal: "wall" }));
      F.doorsOpen = true;
    }
    function closeFrontDoors(F) {
      if (!F.doorsOpen) return;
      /* enterSaloon() rebuilds MAP.rocks from the saloon's own list, so the split
         pieces are usually already gone and the full wall is already back. Only
         restore the wall when the boards are genuinely still open. */
      const whole = frontWallRock();
      const left = MAP.rocks.find(r => r.sal === "wall" && r.y === 1330 && r.w === FRONT_GAP.x - 560);
      const right = MAP.rocks.find(r => r.sal === "wall" && r.y === 1330 && r.w === 2040 - (FRONT_GAP.x + FRONT_GAP.w));
      if (left) MAP.rocks.splice(MAP.rocks.indexOf(left), 1);
      if (right) MAP.rocks.splice(MAP.rocks.indexOf(right), 1);
      if (!whole && F.frontWall) MAP.rocks.push(assignId(Object.assign({}, F.frontWall)));
      F.doorsOpen = false;
    }

    function arriveAfterUnknown(F) {
      F.stage = STAGE.OUTSIDE;
      F.t = 0; F.li = 0; F.bank = null; F.line = null;
      F.saidA = false; F.saidB = false; F.nearDoor = false;
      portal = null;                                   // the way deeper is boarded up
      openFrontDoors(F);
      portal = { x: FRONT_GAP.x + FRONT_GAP.w / 2, y: 1396, r: 42, t: 0 };   // the way out
      const S = Game.saloon;
      if (S) { S.hello = "You came back up. Nobody comes back up."; S.idleT = 14; }
      toast("THE FRONT DOORS ARE OPEN — THE BAR IS STANDING ON SOMETHING");
      try { AudioFX.portal(); } catch (e) {}
    }

    function arriveAfterFounder(F) {
      F.stage = STAGE.DONE;
      F.t = 0; F.li = 0; F.bank = null; F.line = null;
      F.saidA = false; F.saidB = false;
      closeFrontDoors(F);
      portal = { x: SAL_DOOR.x, y: SAL_DOOR.y, r: 46, t: 0 };   // the last door
      const S = Game.saloon;
      if (S) { S.hello = "The floor's quiet. He's still holding it."; S.idleT = 14; }
      toast("THE END OF THE BAR IS OPEN — WALK OUT WHEN YOU'RE READY");
      try { AudioFX.portal(); } catch (e) {}
    }

    const origEnterSaloon = window.enterSaloon;
    window.enterSaloon = function () {
      const F = chapter();
      const prev = F.stage;
      const fromUnknown = !!Game.inUnknown;
      if (fromUnknown) {
        Game.inUnknown = false; Game.unk = null;
        try { unknownHud(false); } catch (e) {}
      }
      const r = origEnterSaloon.apply(this, arguments);
      try {
        /* once the chapter is finished the bar is just the bar: later runs
           use the ordinary saloon and the ordinary ending */
        if (!chapterDone() && (fromUnknown || prev === STAGE.RETURN)) arriveAfterUnknown(F);
        else if (prev === STAGE.CLOSING) arriveAfterFounder(F);
      } catch (e) { console.error("[THE FOUNDATION] saloon arrival:", e); }
      return r;
    };

    /* the saloon's own per-frame business: the barkeep's new lines, nothing else */
    const origUpdateSaloon = window.updateSaloon;
    window.updateSaloon = function (dt) {
      const out = origUpdateSaloon.apply(this, arguments);
      const F = Game.foundation;
      if (!F || !Game.inSaloon || !Game.saloon) return out;
      try { saloonChapterTick(F, dt); } catch (e) { console.error("[THE FOUNDATION] saloon tick:", e); }
      return out;
    };

    function saloonChapterTick(F, dt) {
      F.t += dt;
      tickLine(F, dt);
      const S = Game.saloon, me = localPlayer();
      if (!S || !me) return;
      if (stageIs(F, STAGE.OUTSIDE)) {
        if (F.t > 3.6 && !F.saidA) {
          F.saidA = true;
          salSay(S.keep, "Whatever that was at the bottom, it's dead and I'm still pouring. First one's still on me.", 4.0);
        }
        if (F.t > 9.8 && !F.saidB) {
          F.saidB = true;
          salSay(S.keep, "The bar's built on pilings, and the pilings are built on someone. Go look. Front doors are open.", 4.4);
        }
        if (!F.nearDoor && me.y > 1240 && Math.abs(me.x - (FRONT_GAP.x + FRONT_GAP.w / 2)) < 260) {
          F.nearDoor = true;
          salSay(S.keep, "Mind the step. There isn't one.", 2.8);
        }
      } else if (stageIs(F, STAGE.DONE)) {
        if (F.t > 3.2 && !F.saidA) {
          F.saidA = true;
          salSay(S.keep, "He's still down there holding the floor. Because of you he can stop soon.", 4.2);
        }
        if (!F.saidB && dist2(me.x, me.y, SAL_DOOR.x, SAL_DOOR.y) < 260 * 260) {
          F.saidB = true;
          salSay(S.keep, "That's the door. Walk out when you're ready. I'll keep the light on.", 4.0);
        }
      }
    }

    /* =========================================================
       THE FLOOR TICK — hints and the story's [ E ] actions
       ========================================================= */
    const origUpdateUnknown = window.updateUnknown;
    window.updateUnknown = function (dt) {
      const out = origUpdateUnknown.apply(this, arguments);
      const F = Game.foundation;
      if (!F || Game.inUnknown) return out;
      try {
        if (Game.inSaloon) return out;
        const cf = ModAPI.currentCustomFloor();
        if (!cf || cf.id !== FLOOR_UNDER.id) return out;
        foundationTick(F, dt, out);
      } catch (e) { console.error("[THE FOUNDATION] floor tick:", e); }
      return out;
    };

    function pushOutOfNpc(p, npc) {
      if (!npc) return;
      const d = Math.hypot(p.x - npc.x, p.y - npc.y), min = p.r + 15;
      if (d < min && d > 0.01) {
        p.x = npc.x + (p.x - npc.x) / d * min;
        p.y = npc.y + (p.y - npc.y) / d * min;
        collideWorld(p);
      }
    }

    function foundationTick(F, dt, out) {
      F.t += dt;
      tickLine(F, dt);
      const me = localPlayer();
      if (!me || !F.pos) return;
      const sh = F.pos.shredder, fo = F.pos.founder;

      if (stageIs(F, STAGE.UNDER, STAGE.SCRAPE, STAGE.FIGHT, STAGE.FOUNDER, STAGE.EXIT)) {
        F.aimA = angTo(sh.x, sh.y, me.x, me.y);
        pushOutOfNpc(me, sh);
      }
      if (stageIs(F, STAGE.FOUNDER, STAGE.EXIT)) {
        F.aimB = angTo(fo.x, fo.y, me.x, me.y);
        pushOutOfNpc(me, fo);
      }

      if (stageIs(F, STAGE.UNDER)) {
        if (dist2(me.x, me.y, sh.x, sh.y) < 150 * 150) {
          out.hint = bankOpen(F) ? "[ E ] GO ON" : "[ E ] TALK TO SHREDDER";
          out.act = () => shredderTalk(F);
        }
        return;
      }

      if (stageIs(F, STAGE.SCRAPE)) {
        F.bossT = (F.bossT === undefined ? 1.7 : F.bossT) - dt;
        if (F.bossT <= 0 && !F.bossSpawned) {
          F.stage = STAGE.FIGHT;
          try { spawnBoss(); } catch (e) { console.error("[THE FOUNDATION] spawnBoss:", e); }
        }
        return;
      }

      if (stageIs(F, STAGE.FOUNDER)) {
        if (dist2(me.x, me.y, fo.x, fo.y) < 165 * 165) {
          out.hint = bankOpen(F) ? "[ E ] GO ON" : "[ E ] TALK TO THE FOUNDER";
          out.act = () => founderTalk(F);
        }
      }
    }

    function shredderTalk(F) {
      advanceBank(F, "shredder", CAST.shredder.talk, () => {
        F.metShredder = true;
        registerShredderInBar();
        F.stage = STAGE.SCRAPE;
        F.bossT = 1.7;
        toast("THE PILINGS SHUDDER — SOMETHING IS COMING UP THROUGH THE FLOOR");
        try { AudioFX.bossRoar(); Game.shake = Math.max(Game.shake, 8); } catch (e) {}
      });
    }

    function founderTalk(F) {
      advanceBank(F, "founder", CAST.founder.talk, () => {
        F.stage = STAGE.EXIT;
        F.exitOpen = true;
        portal = { x: SEAL.x, y: SEAL.y, r: 46, t: 0 };
        toast("THE WAY BACK UP OPENS — CLIMB");
        say(F, "founder", "Go on. Tell him the floor's quiet.", 3.4);
        try { AudioFX.portal(); } catch (e) {}
        try { updateSeals(); } catch (e) {}
      });
    }

    function registerShredderInBar() {
      const F = chapter();
      if (F.shredderInBar) return;
      const prevId = ModAPI.currentModId;
      ModAPI.currentModId = "the-foundation";
      try {
        const ok = ModAPI.registerSaloonCharacter({
          id: "shredder", char: "shredder", skin: "voidt",
          x: 1080, y: 646, aim: -Math.PI / 2,
          lines: CAST.shredder.bar
        });
        if (ok) F.shredderInBar = true;
      } catch (e) { console.warn("[THE FOUNDATION] could not seat SHREDDER in the saloon", e); }
      finally { ModAPI.currentModId = prevId; }
    }

    /* =========================================================
       THE SEAMS — ending, portals, floors
       ========================================================= */
    /* the way back opens in the arena, never on top of the warden who just fought
       there: pick a spot on the ring farthest from everyone (so the portal is a
       place you walk to, not something that swallows you before it is drawn) */
    function returnPortalSpot() {
      const u = Game.unk, b = u && u.boss;
      const cx0 = b ? b.x : MAP.w / 2, cy0 = b ? b.y : MAP.h / 2;
      const P = localPlayer();
      const base = P ? angTo(cx0, cy0, P.x, P.y) : Math.PI / 2;
      const margin = 150, R = 300;
      let best = null, bestD = -1;
      for (let i = 0; i < 16; i++) {
        const step = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8);
        const a = base + step;
        const x = clamp(cx0 + Math.cos(a) * R, margin, MAP.w - margin);
        const y = clamp(cy0 + Math.sin(a) * R, margin, MAP.h - margin);
        let d = Infinity;
        for (const p of alivePlayers()) d = Math.min(d, Math.hypot(p.x - x, p.y - y));
        if (d > bestD) { bestD = d; best = { x, y }; }
        if (d >= 190) break;
      }
      return best || { x: cx0, y: cy0 + R };
    }

    const origStartEnding = window.startEnding;
    window.startEnding = function () {
      try {
        if (Game.inUnknown && soloOnly() && !chapterDone()) {
          const F = chapter();
          if (F.stage !== STAGE.ENDED) {
            /* THE UNKNOWN falls and the run does not end: a way back opens */
            F.stage = STAGE.RETURN;
            F.t = 0; F.li = 0; F.bank = null; F.line = null;
            const spot = returnPortalSpot();
            portal = { x: spot.x, y: spot.y, r: 62, t: 0 };
            toast("THE ABYSS IS QUIET — A WAY BACK TO THE BAR OPENS");
            try { AudioFX.portal(); } catch (e) {}
            return;
          }
        }
      } catch (e) { console.error("[THE FOUNDATION] ending seam:", e); }
      return origStartEnding.apply(this, arguments);
    };

    /* the foundation never grows a way down after its warden falls — the
       Founder opens the way up instead. After the chapter, the ending's own
       "fall forever" loop keeps its portal on the bar's door, not the seal. */
    const origSpawnPortal = window.spawnPortal;
    window.spawnPortal = function () {
      const cf = ModAPI.currentCustomFloor();
      if (cf && cf.id === FLOOR_UNDER.id) return;
      const F = Game.foundation;
      if (F && F.stage === STAGE.ENDED && Game.inSaloon) {
        portal = { x: SAL_DOOR.x, y: SAL_DOOR.y, r: 46, t: 0 };
        toast("THE WAY DOWN IS THE WAY OUT");
        try { AudioFX.portal(); } catch (e) {}
        return;
      }
      return origSpawnPortal.apply(this, arguments);
    };

    function goUnder(F) {
      F.stage = STAGE.UNDER;
      if (!ModAPI.enterCustomFloor(FLOOR_UNDER.id)) {
        F.stage = STAGE.OUTSIDE;
        toast("THE FLOOR WILL NOT OPEN — SOMETHING IS WRONG BELOW");
      }
    }
    function returnToSaloon(F) {
      F.stage = STAGE.CLOSING;
      Game.modFloorId = null;
      Game.modFloorReturn = null;
      window.enterSaloon();
    }
    function finalDoor(F) {
      F.stage = STAGE.ENDED;
      markDone();
      /* hand the run back to the game's own ending: the choice over the
         abyss was always the point of the descent. The bar stays lit under
         the gathering runes — you walked out of its last door. */
      portal = null;
      Game.modFloorId = null; Game.modFloorReturn = null;
      origStartEnding();
    }

    const origNextFloor = window.nextFloor;
    window.nextFloor = function () {
      const F = Game.foundation;
      try {
        if (F && soloOnly()) {
          /* THE UNKNOWN lives past floor VIII (mapIdx 7, not the old void index 4),
             so stepping into the return portal must be routed here: base update()
             only sends mapIdx 4 to the saloon and would otherwise wrap nextFloor()
             straight into THE CATACOMB +1 without ever entering the bar. */
          if (F.stage === STAGE.RETURN) {
            Game.modFloorId = null; Game.modFloorReturn = null;
            window.enterSaloon();
            return;
          }
          if (F.stage === STAGE.OUTSIDE && Game.inSaloon) { goUnder(F); return; }
          if (F.stage === STAGE.EXIT) { returnToSaloon(F); return; }
          if (F.stage === STAGE.DONE && Game.inSaloon) { finalDoor(F); return; }
        }
      } catch (e) { console.error("[THE FOUNDATION] nextFloor seam:", e); }
      return origNextFloor.apply(this, arguments);
    };

    /* a fresh run never resumes mid-story */
    if (typeof window.resetRun === "function") {
      const origReset = window.resetRun;
      window.resetRun = function () {
        Game.foundation = null;
        return origReset.apply(this, arguments);
      };
    }

    /* the HUD line under the floor name */
    if (typeof window.updateSeals === "function") {
      const origSeals = window.updateSeals;
      window.updateSeals = function () {
        const r = origSeals.apply(this, arguments);
        try {
          const cf = ModAPI.currentCustomFloor();
          const el = document.getElementById("sealCount");
          if (el && cf && cf.id === FLOOR_UNDER.id) {
            const F = Game.foundation;
            el.textContent = (F && (F.stage === STAGE.FOUNDER || F.stage === STAGE.EXIT || F.stage === STAGE.CLOSING))
              ? "THE PILINGS ARE QUIET" : "THE PILINGS HOLD";
          }
        } catch (e) {}
        return r;
      };
    }

    /* =========================================================
       THE DRAWING
       ========================================================= */
    const origDrawAfterWardens = window.drawAfterWardens;
    window.drawAfterWardens = function () {
      try { drawChapter(); } catch (e) { console.error("[THE FOUNDATION] draw:", e); }
      return origDrawAfterWardens.apply(this, arguments);
    };

    function drawChapter() {
      const F = Game.foundation;
      if (!F || !F.stage) return;
      if (Game.inSaloon) {
        if (stageIs(F, STAGE.OUTSIDE, STAGE.DONE)) drawSaloonChapter(F);
        return;
      }
      if (stageIs(F, STAGE.RETURN) && Game.inUnknown && portal) {
        /* the way back, plainly labelled so it is never mistaken for scenery */
        cx.save();
        cx.font = "bold 12px monospace"; cx.textAlign = "center"; cx.textBaseline = "middle";
        cx.fillStyle = "rgba(201,184,255,0.92)";
        cx.shadowColor = "#9d6bff"; cx.shadowBlur = 14;
        cx.fillText("THE WAY BACK TO THE BAR", portal.x, portal.y - portal.r - 26);
        cx.restore();
        return;
      }
      const cf = ModAPI.currentCustomFloor();
      if (!cf || cf.id !== FLOOR_UNDER.id) return;
      if (!F.pos) return;
      if (stageIs(F, STAGE.UNDER, STAGE.SCRAPE, STAGE.FIGHT, STAGE.FOUNDER, STAGE.EXIT)) {
        const sh = F.pos.shredder;
        CH.drawFigure("shredder", sh.x, sh.y, F.aimA);
      }
      if (stageIs(F, STAGE.FOUNDER, STAGE.EXIT)) {
        const fo = F.pos.founder;
        CH.drawFigure("founder", fo.x, fo.y, F.aimB);
      }
      if (stageIs(F, STAGE.UNDER, STAGE.SCRAPE)) drawScrape(F);
      drawChapterLine(F);
    }

    /* the scrape at the pilings: a thin cold light coming up through the boards */
    function drawScrape(F) {
      const t = Game.time;
      const x = SEAL.x, y = SEAL.y;
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
      cx.save();
      cx.translate(x, y);
      cx.globalAlpha = 0.14 + 0.10 * pulse;
      cx.fillStyle = "#e0b06a";
      cx.beginPath(); cx.arc(0, 0, 96 + 10 * pulse, 0, TAU); cx.fill();
      cx.globalAlpha = 0.4 + 0.25 * pulse;
      cx.strokeStyle = "#ffd9a0"; cx.lineWidth = 2; cx.setLineDash([10, 16]);
      cx.beginPath(); cx.arc(0, 0, 118 + 12 * pulse, t * 0.6, t * 0.6 + TAU); cx.stroke();
      cx.setLineDash([]);
      cx.restore();
      cx.globalAlpha = 1;
    }

    function drawSaloonChapter(F) {
      const D = SAL_DOOR;
      const blink = 0.6 + 0.4 * Math.sin(Game.time * 2.4);
      cx.save();
      if (stageIs(F, STAGE.OUTSIDE)) {
        /* the right-hand portal is boarded: planks across the frame, a nailed sign */
        cx.save();
        cx.translate(D.x, D.y);
        cx.globalAlpha = 0.95;
        cx.fillStyle = "#2b1d16";
        cx.fillRect(-74, -72, 148, 104);
        for (let k = -1; k <= 1; k++) {
          cx.save();
          cx.rotate(k * 0.12);
          cx.fillStyle = "#5a3a26";
          cx.fillRect(-70, k * 34 - 8, 140, 16);
          cx.strokeStyle = "#2b1d16"; cx.lineWidth = 2;
          cx.strokeRect(-70, k * 34 - 8, 140, 16);
          cx.fillStyle = "rgba(210,170,110,0.5)";
          cx.beginPath(); cx.arc(-58, k * 34, 2, 0, TAU); cx.fill();
          cx.beginPath(); cx.arc(58, k * 34, 2, 0, TAU); cx.fill();
          cx.restore();
        }
        cx.fillStyle = "#1a120e";
        cx.fillRect(-66, 44, 132, 26);
        cx.strokeStyle = "#c9b8ff"; cx.globalAlpha = 0.5 * blink; cx.lineWidth = 1.5;
        cx.strokeRect(-66, 44, 132, 26);
        cx.globalAlpha = 0.55 * blink;
        cx.fillStyle = "#c9b8ff"; cx.font = "bold 11px monospace";
        cx.textAlign = "center"; cx.textBaseline = "middle";
        cx.fillText("BOARDED UP", 0, 57);
        cx.restore();

        /* the front doors stand open: the dark outside, the panels folded flat */
        const gx = FRONT_GAP.x, gw = FRONT_GAP.w;
        cx.fillStyle = "#07050c";
        cx.fillRect(gx, FRONT_GAP.y, gw, FRONT_GAP.h);
        /* lamplight spilling out over the threshold */
        cx.save();
        cx.beginPath(); cx.rect(gx, FRONT_GAP.y + FRONT_GAP.h, gw, 130); cx.clip();
        const lg = cx.createLinearGradient(0, FRONT_GAP.y + FRONT_GAP.h, 0, FRONT_GAP.y + FRONT_GAP.h + 130);
        lg.addColorStop(0, "rgba(242,179,109,0.22)");
        lg.addColorStop(1, "rgba(242,179,109,0)");
        cx.fillStyle = lg;
        cx.fillRect(gx, FRONT_GAP.y + FRONT_GAP.h, gw, 130);
        cx.restore();
        /* the two panels, swung outward and flat against the wall */
        cx.fillStyle = "#5a3a26";
        cx.strokeStyle = "#2b1d16"; cx.lineWidth = 2;
        for (const side of [-1, 1]) {
          cx.save();
          cx.translate(side < 0 ? gx : gx + gw, FRONT_GAP.y + 8);
          cx.rotate(side * 0.06);
          cx.fillRect(side < 0 ? -16 : 0, 0, 16, 72);
          cx.strokeRect(side < 0 ? -16 : 0, 0, 16, 72);
          cx.restore();
        }
        /* a step worn into the boards */
        cx.fillStyle = "rgba(90,58,38,0.9)";
        cx.fillRect(gx - 14, FRONT_GAP.y + FRONT_GAP.h, gw + 28, 10);
        cx.fillStyle = "rgba(201,184,255,0.5)";
        cx.font = "bold 10px monospace"; cx.textAlign = "center"; cx.textBaseline = "middle";
        cx.fillText("OUTSIDE", gx + gw / 2, FRONT_GAP.y + FRONT_GAP.h + 30);
      } else if (stageIs(F, STAGE.DONE)) {
        /* the end of the bar, lit: the last door */
        cx.save();
        cx.translate(D.x, D.y);
        cx.globalAlpha = 0.22 + 0.12 * blink;
        cx.fillStyle = "#f2b36d";
        cx.beginPath(); cx.arc(0, 0, 92, 0, TAU); cx.fill();
        cx.globalAlpha = 0.75;
        cx.fillStyle = "#1a120e";
        cx.fillRect(-66, 44, 132, 26);
        cx.strokeStyle = "#f2b36d"; cx.lineWidth = 1.5;
        cx.strokeRect(-66, 44, 132, 26);
        cx.fillStyle = "#f2b36d"; cx.font = "bold 11px monospace";
        cx.textAlign = "center"; cx.textBaseline = "middle";
        cx.fillText("WALK OUT", 0, 57);
        cx.restore();
        /* the front doors shut again, barred */
        const gx = FRONT_GAP.x, gw = FRONT_GAP.w;
        cx.fillStyle = "#5a3a26";
        cx.fillRect(gx - 4, FRONT_GAP.y - 2, gw + 8, 14);
        cx.fillRect(gx - 4, FRONT_GAP.y + FRONT_GAP.h - 12, gw + 8, 14);
        cx.fillStyle = "#3a2418";
        cx.fillRect(gx + gw / 2 - 3, FRONT_GAP.y + 6, 6, FRONT_GAP.h - 12);
        cx.strokeStyle = "#1c110b"; cx.lineWidth = 2;
        cx.strokeRect(gx - 4, FRONT_GAP.y - 2, gw + 8, 14);
        cx.strokeRect(gx - 4, FRONT_GAP.y + FRONT_GAP.h - 12, gw + 8, 14);
      }
      cx.restore();
    }

    /* one speech bubble, in world units so it reads at any zoom */
    function drawChapterLine(F) {
      const L = F.line;
      if (!L || !L.x && !L.y) return;
      const fs = Math.round(clamp(12 / ZOOM, 13, 19)), bh = fs + 11;
      const a = clamp(Math.min(L.t / 0.15, (L.life - L.t) / 0.35), 0, 1);
      if (a <= 0) return;
      const col = (CAST[L.who] && CAST[L.who].color) || "#e8e2d0";
      cx.save();
      cx.font = "bold " + fs + "px monospace";
      cx.textAlign = "center"; cx.textBaseline = "middle";
      const w = cx.measureText(L.txt).width + 18;
      const x = clamp(L.x, Game.cam.x + w / 2 + 6, Game.cam.x + VW - w / 2 - 6);
      let y = L.y - 34 - bh / 2 - Math.min(L.t, 0.3) * 10;
      if ((y - bh / 2 - Game.cam.y) * ZOOM < 80) y = L.y + 34 + bh / 2;
      cx.globalAlpha = a * 0.82;
      cx.fillStyle = "#0b0b14";
      cx.fillRect(x - w / 2, y - bh / 2, w, bh);
      cx.globalAlpha = a;
      cx.strokeStyle = col; cx.lineWidth = 1.5;
      cx.strokeRect(x - w / 2 + 0.75, y - bh / 2 + 0.75, w - 1.5, bh - 1.5);
      cx.fillStyle = "#e8e2d0";
      cx.fillText(L.txt, x, y + 1);
      cx.restore();
      cx.globalAlpha = 1;
    }

    /* =========================================================
       CONSOLE — jump the chapter for testing
       ========================================================= */
    try {
      ModAPI.registerCommand("foundation", (args) => {
        const sub = (args[0] || "status").toLowerCase();
        const F = chapter();
        if (sub === "status") {
          return "THE FOUNDATION\n" +
            "  stage: " + (F.stage || "not started") + "\n" +
            "  chapter finished: " + chapterDone() + "\n" +
            "  shredder met: " + !!F.metShredder + "  boss spawned: " + !!F.bossSpawned + "\n" +
            "  floors: " + FLOOR_UNDER.id + " (warden " + (FLOOR_UNDER.boss || "none") + ", kind " + FLOOR_UNDER.kind + ")";
        }
        if (sub === "reset") {
          Game.foundation = null;
          try { Meta.foundation = null; if (typeof metaSave === "function") metaSave(); } catch (e) {}
          return "THE FOUNDATION reset — the chapter will play again on the next UNKNOWN kill.";
        }
        if (!players || !players.length) return "Start a run first.";
        if (sub === "saloon") {
          Game.inUnknown = false; Game.unk = null;
          F.stage = STAGE.RETURN;
          window.enterSaloon();
          return "Arriving in THE SINGULAR after the fall.";
        }
        if (sub === "under") {
          F.stage = STAGE.UNDER;
          return ModAPI.enterCustomFloor(FLOOR_UNDER.id) ? "Walking under the bar…" : "Could not enter the floor (solo run only).";
        }
        if (sub === "boss") {
          if (!ModAPI.currentCustomFloor()) return "Stand on the foundation first: foundation under";
          F.stage = STAGE.SCRAPE; F.bossT = 0.2; F.bossSpawned = false;
          return "THE UNDERCROFT is coming up.";
        }
        if (sub === "done") {
          if (!Game.inSaloon) return "Stand in the saloon first: foundation saloon";
          arriveAfterFounder(F);
          return "The saloon, door open.";
        }
        return "Usage: foundation [status | saloon | under | boss | done | reset]";
      }, {
        description: "THE FOUNDATION chapter — status and jump points",
        usage: "foundation [status|saloon|under|boss|done|reset]"
      });
    } catch (e) {}

    try { ModAPI.log("THE FOUNDATION armed — the bar is standing on someone", "log"); } catch (e) {}
  })(window.ModAPI);
})();
