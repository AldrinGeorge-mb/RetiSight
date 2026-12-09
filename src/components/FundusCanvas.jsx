import React, { useEffect, useRef } from 'react';

// Pseudo-random deterministic generator for repeatable lesion/vessel placement per screening
function mulberry32(a) {
  return function rng() {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawRetinalFundus(canvas, screening, viewMode, gradCamOn, gradCamOpacity, activeDisease) {
  if (!canvas || !screening) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const cx = W / 2;
  const cy = H / 2;

  ctx.clearRect(0, 0, W, H);
  // Dark-room canvas background (#0B1120)
  ctx.fillStyle = '#0B1120';
  ctx.fillRect(0, 0, W, H);

  const isOD = screening.eye_side === 'OD';
  const seed = screening.image_meta?.visual_seed || 101;
  const rng = mulberry32(seed);
  const probs = screening.probabilities || { DR: 10, Glaucoma: 10, AMD: 10, HR: 10 };
  const iqaCode = screening.iqa?.code;

  // FOV radius & zoom depending on Raw vs Cropped vs CLAHE
  const isRaw = viewMode === 'raw';
  const isClahe = viewMode === 'clahe';
  const radius = isRaw ? W * 0.36 : W * 0.44;
  const scale = isRaw ? 0.85 : 1.04;

  // Anatomical positions (OD: optic disc nasal/right; OS: optic disc nasal/left)
  const discX = cx + (isOD ? radius * 0.42 : -radius * 0.42);
  const discY = cy - radius * 0.04;
  const maculaX = cx + (isOD ? -radius * 0.22 : radius * 0.22);
  const maculaY = cy + radius * 0.05;

  // If rejected by blur, apply slight blur filter
  ctx.save();
  if (iqaCode === 'IQA_BLUR') {
    ctx.filter = 'blur(4px)';
  } else if (isClahe) {
    ctx.filter = 'contrast(1.32) saturate(1.18) brightness(1.04)';
  } else if (isRaw) {
    ctx.filter = 'contrast(0.92) brightness(0.9)';
  }

  // Draw adapter outer vignette in Raw mode
  if (isRaw) {
    ctx.fillStyle = '#050811';
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Clip to retinal FOV
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  if (screening.image_meta?.custom_data_url) {
    const img = new Image();
    img.src = screening.image_meta.custom_data_url;
    if (img.complete && img.naturalWidth > 0) {
      const drawW = radius * 2 * (isRaw ? 1 : 1.15);
      ctx.drawImage(img, cx - drawW / 2, cy - drawW / 2, drawW, drawW);
    } else {
      // Fallback gradient while image loads
      const bgGrad = ctx.createRadialGradient(maculaX, maculaY, radius * 0.1, cx, cy, radius);
      bgGrad.addColorStop(0, '#c2410c');
      bgGrad.addColorStop(0.65, '#7c2d12');
      bgGrad.addColorStop(1, '#290704');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    }
  } else {
    // Rich synthetic retinal background
    const bgGrad = ctx.createRadialGradient(maculaX, maculaY, radius * 0.08, cx, cy, radius);
    if (iqaCode === 'IQA_LOW_LIGHT') {
      bgGrad.addColorStop(0, '#431407');
      bgGrad.addColorStop(0.7, '#1c0a04');
      bgGrad.addColorStop(1, '#090302');
    } else if (isClahe) {
      bgGrad.addColorStop(0, '#d9531e');
      bgGrad.addColorStop(0.58, '#9a3412');
      bgGrad.addColorStop(1, '#3b0a05');
    } else {
      bgGrad.addColorStop(0, '#c2410c');
      bgGrad.addColorStop(0.62, '#7c2d12');
      bgGrad.addColorStop(1, '#2b0904');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

    // Subtle choroidal texture
    for (let i = 0; i < 45; i += 1) {
      const rx = cx + (rng() - 0.5) * radius * 1.8;
      const ry = cy + (rng() - 0.5) * radius * 1.8;
      const rr = (12 + rng() * 28) * scale;
      ctx.fillStyle = isClahe ? 'rgba(255,140,80,0.05)' : 'rgba(255,120,60,0.03)';
      ctx.beginPath();
      ctx.arc(rx, ry, rr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Macula & Foveal Reflex
    const macGrad = ctx.createRadialGradient(maculaX, maculaY, 2, maculaX, maculaY, radius * 0.24);
    macGrad.addColorStop(0, 'rgba(65, 14, 10, 0.72)');
    macGrad.addColorStop(0.55, 'rgba(90, 22, 12, 0.35)');
    macGrad.addColorStop(1, 'rgba(120, 35, 16, 0)');
    ctx.fillStyle = macGrad;
    ctx.beginPath();
    ctx.arc(maculaX, maculaY, radius * 0.24, 0, Math.PI * 2);
    ctx.fill();

    // Optic Disc & Cup (enlarged cup if Glaucoma probability elevated)
    const discR = radius * 0.145;
    const discGrad = ctx.createRadialGradient(discX, discY, discR * 0.15, discX, discY, discR);
    discGrad.addColorStop(0, '#fef9c3');
    discGrad.addColorStop(0.68, '#fdba74');
    discGrad.addColorStop(0.95, '#fb923c');
    discGrad.addColorStop(1, 'rgba(251,146,60,0)');
    ctx.fillStyle = discGrad;
    ctx.beginPath();
    ctx.arc(discX, discY, discR, 0, Math.PI * 2);
    ctx.fill();

    // Optic Cup (CDR larger when Glaucoma is high)
    const cdr = probs.Glaucoma >= 50 ? 0.68 : 0.35;
    ctx.fillStyle = 'rgba(255, 251, 235, 0.85)';
    ctx.beginPath();
    ctx.arc(discX, discY, discR * cdr, 0, Math.PI * 2);
    ctx.fill();

    // Retinal Vascular Arcades (superior/inferior temporal & nasal branches)
    const dir = isOD ? -1 : 1; // temporal direction toward macula
    const drawVessel = (pts, width, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i += 2) {
        const cpx = pts[i][0];
        const cpy = pts[i][1];
        const ex = pts[i + 1] ? pts[i + 1][0] : cpx;
        const ey = pts[i + 1] ? pts[i + 1][1] : cpy;
        ctx.quadraticCurveTo(cpx, cpy, ex, ey);
      }
      ctx.stroke();
    };

    const veinColor = isClahe ? 'rgba(92, 8, 8, 0.92)' : 'rgba(108, 16, 16, 0.82)';
    const arteryColor = isClahe ? 'rgba(155, 22, 16, 0.88)' : 'rgba(165, 32, 24, 0.72)';
    const arteryWidth = probs.HR >= 50 ? 1.8 : 2.8; // arteriolar narrowing in HR

    // Superior temporal vein & artery
    drawVessel(
      [
        [discX, discY],
        [discX + dir * radius * 0.25, discY - radius * 0.48],
        [maculaX + dir * radius * 0.15, cy - radius * 0.36],
      ],
      4.4,
      veinColor
    );
    drawVessel(
      [
        [discX, discY - 3],
        [discX + dir * radius * 0.22, discY - radius * 0.42],
        [maculaX + dir * radius * 0.18, cy - radius * 0.3],
      ],
      arteryWidth,
      arteryColor
    );

    // Inferior temporal vein & artery
    drawVessel(
      [
        [discX, discY],
        [discX + dir * radius * 0.28, discY + radius * 0.5],
        [maculaX + dir * radius * 0.16, cy + radius * 0.38],
      ],
      4.4,
      veinColor
    );
    drawVessel(
      [
        [discX, discY + 3],
        [discX + dir * radius * 0.24, discY + radius * 0.44],
        [maculaX + dir * radius * 0.2, cy + radius * 0.32],
      ],
      arteryWidth,
      arteryColor
    );

    // Nasal branches
    drawVessel(
      [
        [discX, discY],
        [discX - dir * radius * 0.24, discY - radius * 0.34],
        [discX - dir * radius * 0.48, discY - radius * 0.45],
      ],
      3.4,
      veinColor
    );
    drawVessel(
      [
        [discX, discY],
        [discX - dir * radius * 0.26, discY + radius * 0.32],
        [discX - dir * radius * 0.46, discY + radius * 0.46],
      ],
      3.2,
      veinColor
    );

    // Fine capillary twigs
    for (let i = 0; i < 10; i += 1) {
      const ang = (i / 10) * Math.PI * 2 + rng() * 0.3;
      const sx = discX + Math.cos(ang) * radius * 0.25;
      const sy = discY + Math.sin(ang) * radius * 0.25;
      const ex = sx + Math.cos(ang + 0.35) * radius * 0.28;
      const ey = sy + Math.sin(ang + 0.35) * radius * 0.28;
      drawVessel(
        [
          [sx, sy],
          [(sx + ex) / 2 + (rng() - 0.5) * 20, (sy + ey) / 2 + (rng() - 0.5) * 20],
          [ex, ey],
        ],
        1.4,
        veinColor
      );
    }

    // Pathology features: DR (microaneurysms & hard exudates)
    if (probs.DR >= 45) {
      const count = probs.DR >= 70 ? 18 : 9;
      for (let i = 0; i < count; i += 1) {
        const lx = maculaX + (rng() - 0.5) * radius * 0.72;
        const ly = maculaY + (rng() - 0.5) * radius * 0.65;
        // Microaneurysm / dot hemorrhage
        ctx.fillStyle = isClahe ? '#450a0a' : '#7f1d1d';
        ctx.beginPath();
        ctx.arc(lx, ly, (2 + rng() * 3) * scale, 0, Math.PI * 2);
        ctx.fill();
        // Hard exudate cluster
        if (i % 3 === 0) {
          ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
          ctx.beginPath();
          ctx.arc(lx + 7, ly - 5, (2 + rng() * 2.5) * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Pathology features: AMD (macular drusen)
    if (probs.AMD >= 45) {
      const count = probs.AMD >= 70 ? 20 : 11;
      for (let i = 0; i < count; i += 1) {
        const dx = maculaX + (rng() - 0.5) * radius * 0.36;
        const dy = maculaY + (rng() - 0.5) * radius * 0.34;
        ctx.fillStyle = 'rgba(254, 243, 199, 0.72)';
        ctx.beginPath();
        ctx.arc(dx, dy, (2.2 + rng() * 3.5) * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Glare artifact if rejected by IQA_GLARE
    if (iqaCode === 'IQA_GLARE') {
      const glareGrad = ctx.createRadialGradient(cx + 35, cy - 35, 8, cx + 35, cy - 35, radius * 0.52);
      glareGrad.addColorStop(0, 'rgba(255,255,255,0.96)');
      glareGrad.addColorStop(0.45, 'rgba(255,255,255,0.58)');
      glareGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glareGrad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    }
  }

  // Spatially Aligned Grad-CAM Heatmap Overlay
  if (gradCamOn && screening.iqa?.accepted && gradCamOpacity > 0) {
    ctx.filter = 'none';
    const alpha = Math.min(1, Math.max(0, gradCamOpacity / 100));

    const drawHeatHotspot = (hx, hy, hr, intensity = 1) => {
      const grad = ctx.createRadialGradient(hx, hy, hr * 0.05, hx, hy, hr);
      grad.addColorStop(0, `rgba(239, 68, 68, ${0.88 * alpha * intensity})`);
      grad.addColorStop(0.32, `rgba(245, 158, 11, ${0.72 * alpha * intensity})`);
      grad.addColorStop(0.62, `rgba(34, 211, 238, ${0.46 * alpha * intensity})`);
      grad.addColorStop(0.85, `rgba(37, 99, 235, ${0.22 * alpha * intensity})`);
      grad.addColorStop(1, 'rgba(37, 99, 235, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(hx, hy, hr, 0, Math.PI * 2);
      ctx.fill();
    };

    if (activeDisease === 'Glaucoma') {
      drawHeatHotspot(discX, discY, radius * 0.36, 1.0);
      drawHeatHotspot(discX, discY - radius * 0.14, radius * 0.22, 0.7);
    } else if (activeDisease === 'AMD') {
      drawHeatHotspot(maculaX, maculaY, radius * 0.34, 1.0);
    } else if (activeDisease === 'HR') {
      const dir = isOD ? -1 : 1;
      drawHeatHotspot(discX + dir * radius * 0.25, discY - radius * 0.36, radius * 0.28, 0.95);
      drawHeatHotspot(discX + dir * radius * 0.25, discY + radius * 0.38, radius * 0.28, 0.85);
    } else {
      // DR default: perimacular arcades + temporal exudate zones
      drawHeatHotspot(maculaX + (isOD ? -15 : 15), maculaY - radius * 0.16, radius * 0.32, 0.95);
      drawHeatHotspot(maculaX - (isOD ? -12 : 12), maculaY + radius * 0.22, radius * 0.26, 0.8);
    }
  }

  ctx.restore(); // end circular FOV clip
  ctx.restore(); // end filter

  // Subtle dark-room HUD overlay labels
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(10, 10, 190, 26);
  ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
  ctx.strokeRect(10, 10, 190, 26);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 11px monospace';
  const modeLabel = isRaw ? 'RAW 20D' : isClahe ? 'FOV CROP + CLAHE' : 'FOV CROPPED';
  ctx.fillText(`${screening.eye_side} • ${modeLabel}`, 18, 27);
}

export default function FundusCanvas({
  screening,
  viewMode = 'clahe',
  gradCamOn = true,
  gradCamOpacity = 65,
  activeDisease = 'DR',
  width = 460,
  height = 460,
  className = '',
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    drawRetinalFundus(canvas, screening, viewMode, gradCamOn, gradCamOpacity, activeDisease);

    if (screening?.image_meta?.custom_data_url) {
      const img = new Image();
      img.onload = () => {
        drawRetinalFundus(canvas, screening, viewMode, gradCamOn, gradCamOpacity, activeDisease);
      };
      img.src = screening.image_meta.custom_data_url;
    }
  }, [screening, viewMode, gradCamOn, gradCamOpacity, activeDisease]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      aria-label={`Retinal fundus visualization (${viewMode}) for ${screening?.patient_id} ${screening?.eye_side}`}
      className={`rounded-2xl bg-[#0B1120] border border-slate-800 shadow-inner max-w-full h-auto block ${className}`}
    />
  );
}
