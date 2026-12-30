import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const stages = {
  welcome: document.getElementById("welcome"),
  intro: document.getElementById("intro"),
  wish: document.getElementById("wish"),
  universe: document.getElementById("universe")
};

const startButton = document.getElementById("start-button");
const replayButton = document.getElementById("replay-button");
const loader = document.getElementById("loader");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (milliseconds) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

let sequenceRunning = false;
let universe = null;
let soundscape = null;

function showStage(name) {
  Object.entries(stages).forEach(([key, element]) => {
    element.classList.toggle("stage-visible", key === name);
  });
}

function smoothstep(min, max, value) {
  const x = THREE.MathUtils.clamp((value - min) / (max - min), 0, 1);
  return x * x * (3 - 2 * x);
}

class Soundscape {
  constructor() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;

    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = 0.11;
    this.master.connect(this.context.destination);

    const filter = this.context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 850;
    filter.Q.value = 0.8;
    filter.connect(this.master);

    [110, 164.81, 220, 329.63].forEach((frequency, index) => {
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      const lfo = this.context.createOscillator();
      const lfoGain = this.context.createGain();

      oscillator.type = index % 2 ? "sine" : "triangle";
      oscillator.frequency.value = frequency;
      gain.gain.value = index < 2 ? 0.022 : 0.012;
      lfo.frequency.value = 0.05 + index * 0.017;
      lfoGain.gain.value = gain.gain.value * 0.38;

      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      oscillator.connect(gain);
      gain.connect(filter);
      oscillator.start();
      lfo.start();
    });
  }

  resume() {
    if (this.context?.state === "suspended") this.context.resume();
  }

  boom(intensity = 1) {
    if (!this.context || this.context.state !== "running") return;
    const now = this.context.currentTime;
    const length = Math.floor(this.context.sampleRate * 0.7);
    const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
    const channel = buffer.getChannelData(0);

    for (let i = 0; i < length; i += 1) {
      const envelope = Math.pow(1 - i / length, 2.5);
      channel[i] = (Math.random() * 2 - 1) * envelope;
    }

    const noise = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    const thump = this.context.createOscillator();
    const thumpGain = this.context.createGain();

    noise.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1200, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.65);
    gain.gain.setValueAtTime(0.12 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);

    thump.type = "sine";
    thump.frequency.setValueAtTime(85, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.32);
    thumpGain.gain.setValueAtTime(0.08 * intensity, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    thump.connect(thumpGain);
    thumpGain.connect(this.master);
    noise.start(now);
    thump.start(now);
    thump.stop(now + 0.36);
  }
}

class TextParticleScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.particles = [];
    this.running = false;
    this.startTime = 0;
    this.frame = 0;
    this.resize = this.resize.bind(this);
    this.animate = this.animate.bind(this);
    window.addEventListener("resize", this.resize);
  }

  createDotSprite(color) {
    const sprite = document.createElement("canvas");
    sprite.width = 12;
    sprite.height = 12;
    const context = sprite.getContext("2d");
    context.fillStyle = color;
    context.beginPath();
    context.arc(6, 6, 4.8, 0, Math.PI * 2);
    context.fill();
    return sprite;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.context.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.buildParticles();
  }

  buildParticles() {
    if (!this.width || !this.height) return;

    const sampleCanvas = document.createElement("canvas");
    sampleCanvas.width = this.width;
    sampleCanvas.height = this.height;
    const context = sampleCanvas.getContext("2d", { willReadFrequently: true });
    const text = "小jio祝你新年快乐";
    let fontSize = Math.min(104, Math.max(36, this.width / 10.8));

    context.font = "600 " + fontSize + "px Microsoft YaHei, PingFang SC, sans-serif";
    while (context.measureText(text).width > this.width * 0.86 && fontSize > 30) {
      fontSize -= 2;
      context.font = "600 " + fontSize + "px Microsoft YaHei, PingFang SC, sans-serif";
    }

    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#fff";
    context.fillText(text, this.width / 2, this.height / 2);

    const pixels = context.getImageData(0, 0, this.width, this.height).data;
    const gap = this.width < 650 ? 3 : 4;
    const particles = [];
    const white = this.createDotSprite("#ffffff");

    for (let y = 0; y < this.height; y += gap) {
      for (let x = 0; x < this.width; x += gap) {
        const alpha = pixels[(y * this.width + x) * 4 + 3];
        if (alpha > 90 && Math.random() > 0.12) {
          particles.push({
            x: Math.random() * this.width,
            y: Math.random() * this.height,
            tx: x,
            ty: y,
            size: gap * (0.74 + Math.random() * 0.2),
            delay: Math.random() * 0.48,
            drift: Math.random() * Math.PI * 2,
            sprite: white
          });
        }
      }
    }
    this.particles = particles;
  }

  start() {
    this.resize();
    this.running = true;
    this.startTime = performance.now();
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.animate);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.context.clearRect(0, 0, this.width, this.height);
  }

  animate(time) {
    if (!this.running) return;
    const elapsed = (time - this.startTime) / 1000;
    const context = this.context;
    context.clearRect(0, 0, this.width, this.height);
    context.globalCompositeOperation = "source-over";

    this.particles.forEach((particle, index) => {
      const raw = THREE.MathUtils.clamp((elapsed - particle.delay) / 1.25, 0, 1);
      const progress = 1 - Math.pow(1 - raw, 4);
      particle.x += (particle.tx - particle.x) * (0.045 + progress * 0.09);
      particle.y += (particle.ty - particle.y) * (0.045 + progress * 0.09);

      const floatX = Math.sin(elapsed * 1.4 + particle.drift) * (1 - progress) * 12;
      const floatY = Math.cos(elapsed * 1.1 + particle.drift) * (1 - progress) * 9;
      const size = particle.size;

      context.globalAlpha = Math.max(0, progress);
      context.drawImage(
        particle.sprite,
        particle.x + floatX - size / 2,
        particle.y + floatY - size / 2,
        size,
        size
      );
    });

    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    this.frame = requestAnimationFrame(this.animate);
  }
}

function makeParticleMaterial(size, opacity = 1) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSize: { value: size },
      uOpacity: { value: opacity }
    },
    vertexShader: [
      "attribute float aScale;",
      "attribute float aPhase;",
      "attribute vec3 color;",
      "varying vec3 vColor;",
      "uniform float uTime;",
      "uniform float uSize;",
      "void main() {",
      "  vColor = color;",
      "  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);",
      "  float sparkle = 0.78 + 0.32 * sin(uTime * 3.4 + aPhase);",
      "  gl_PointSize = clamp(uSize * aScale * sparkle * (330.0 / max(1.0, -mvPosition.z)), 1.0, 36.0);",
      "  gl_Position = projectionMatrix * mvPosition;",
      "}"
    ].join("\n"),
    fragmentShader: [
      "varying vec3 vColor;",
      "uniform float uOpacity;",
      "void main() {",
      "  float distanceToCenter = length(gl_PointCoord - vec2(0.5)) * 2.0;",
      "  if (distanceToCenter > 1.0) discard;",
      "  float core = smoothstep(0.28, 0.0, distanceToCenter);",
      "  float halo = pow(max(0.0, 1.0 - distanceToCenter), 2.1);",
      "  float alpha = (core + halo * 0.72) * uOpacity;",
      "  gl_FragColor = vec4(vColor * (1.15 + core * 2.2), alpha);",
      "}"
    ].join("\n"),
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: true
  });
}

function setParticleAttributes(geometry, count, colorFactory) {
  const colors = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const phases = new Float32Array(count);
  const color = new THREE.Color();

  for (let i = 0; i < count; i += 1) {
    colorFactory(color, i);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    scales[i] = 0.65 + Math.random() * 1.45;
    phases[i] = Math.random() * Math.PI * 2;
  }

  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
}

class Firework {
  constructor(scene, targetX, targetY, color, sound) {
    this.scene = scene;
    this.sound = sound;
    this.color = new THREE.Color(color);
    this.age = 0;
    this.duration = 0.72 + Math.random() * 0.32;
    this.start = new THREE.Vector3(
      targetX + (Math.random() - 0.5) * 1.3,
      -6.4,
      (Math.random() - 0.5) * 2
    );
    this.target = new THREE.Vector3(targetX, targetY, (Math.random() - 0.5) * 1.8);
    this.exploded = false;
    this.dead = false;
    this.createRocket();
  }

  createRocket() {
    const count = 28;
    const positions = new Float32Array(count * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    setParticleAttributes(geometry, count, (color, index) => {
      color.copy(index < 5 ? new THREE.Color("#ffffff") : this.color);
    });
    this.rocketMaterial = makeParticleMaterial(0.12, 1);
    this.rocket = new THREE.Points(geometry, this.rocketMaterial);
    this.rocket.frustumCulled = false;
    this.scene.add(this.rocket);
  }

  explode() {
    this.exploded = true;
    this.scene.remove(this.rocket);
    this.rocket.geometry.dispose();
    this.rocket.material.dispose();
    this.sound?.boom(0.65 + Math.random() * 0.35);

    const count = window.innerWidth < 700 ? 145 : 230;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const lives = new Float32Array(count);
    const center = this.target;

    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = center.x;
      positions[i * 3 + 1] = center.y;
      positions[i * 3 + 2] = center.z;

      const angle = Math.random() * Math.PI * 2;
      const zAngle = (Math.random() - 0.5) * 1.05;
      const speed = 1.8 + Math.pow(Math.random(), 0.42) * 4.6;
      velocities[i * 3] = Math.cos(angle) * Math.cos(zAngle) * speed;
      velocities[i * 3 + 1] = Math.sin(angle) * Math.cos(zAngle) * speed;
      velocities[i * 3 + 2] = Math.sin(zAngle) * speed * 0.7;
      lives[i] = 0.85 + Math.random() * 0.9;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    setParticleAttributes(geometry, count, (color, index) => {
      if (index % 17 === 0) color.set("#ffffff");
      else if (index % 13 === 0) color.set("#ffd978");
      else color.copy(this.color);
    });

    this.burstMaterial = makeParticleMaterial(0.14, 1);
    this.burst = new THREE.Points(geometry, this.burstMaterial);
    this.burst.frustumCulled = false;
    this.scene.add(this.burst);
    this.velocities = velocities;
    this.lives = lives;
    this.burstAge = 0;
  }

  update(delta, time) {
    this.age += delta;
    if (!this.exploded) {
      const progress = Math.min(1, this.age / this.duration);
      const eased = 1 - Math.pow(1 - progress, 2.2);
      const head = new THREE.Vector3().lerpVectors(this.start, this.target, eased);
      const positions = this.rocket.geometry.attributes.position.array;
      const count = positions.length / 3;

      for (let i = 0; i < count; i += 1) {
        const lag = i * 0.036;
        const tailProgress = Math.max(0, eased - lag);
        positions[i * 3] = THREE.MathUtils.lerp(this.start.x, this.target.x, tailProgress);
        positions[i * 3 + 1] = THREE.MathUtils.lerp(this.start.y, this.target.y, tailProgress);
        positions[i * 3 + 2] = THREE.MathUtils.lerp(this.start.z, this.target.z, tailProgress);
      }
      positions[0] = head.x;
      positions[1] = head.y;
      positions[2] = head.z;
      this.rocket.geometry.attributes.position.needsUpdate = true;
      this.rocketMaterial.uniforms.uTime.value = time;

      if (progress >= 1) this.explode();
      return;
    }

    this.burstAge += delta;
    const positions = this.burst.geometry.attributes.position.array;
    let alive = 0;

    for (let i = 0; i < this.lives.length; i += 1) {
      this.lives[i] -= delta;
      if (this.lives[i] <= 0) continue;
      alive += 1;
      const offset = i * 3;
      this.velocities[offset] *= Math.pow(0.982, delta * 60);
      this.velocities[offset + 1] = this.velocities[offset + 1] * Math.pow(0.982, delta * 60) - 1.22 * delta;
      this.velocities[offset + 2] *= Math.pow(0.982, delta * 60);
      positions[offset] += this.velocities[offset] * delta;
      positions[offset + 1] += this.velocities[offset + 1] * delta;
      positions[offset + 2] += this.velocities[offset + 2] * delta;
    }

    this.burst.geometry.attributes.position.needsUpdate = true;
    this.burstMaterial.uniforms.uTime.value = time;
    this.burstMaterial.uniforms.uOpacity.value = Math.max(0, 1 - this.burstAge / 1.85);

    if (alive === 0 || this.burstAge > 2.1) {
      this.scene.remove(this.burst);
      this.burst.geometry.dispose();
      this.burst.material.dispose();
      this.dead = true;
    }
  }

  dispose() {
    if (this.rocket) {
      this.scene.remove(this.rocket);
      this.rocket.geometry.dispose();
      this.rocket.material.dispose();
    }
    if (this.burst) {
      this.scene.remove(this.burst);
      this.burst.geometry.dispose();
      this.burst.material.dispose();
    }
    this.dead = true;
  }
}

class LoveUniverse {
  constructor(root, sound) {
    this.root = root;
    this.sound = sound;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x010003);
    this.scene.fog = new THREE.FogExp2(0x030008, 0.021);
    this.clock = new THREE.Clock();
    this.active = false;
    this.fireworks = [];
    this.scheduleIndex = 0;
    this.pointer = new THREE.Vector2();
    this.pointerTarget = new THREE.Vector2();
    this.dragRotation = new THREE.Vector2(0.08, 0);
    this.dragTarget = new THREE.Vector2(0.08, 0);
    this.isDragging = false;
    this.dragDistance = 0;

    this.palette = ["#a957ff", "#ff304f", "#ff43b5", "#ffd15c", "#28c8ff"];
    this.schedule = [
      [0.05, -5.2, 3.7, 0], [0.48, 4.8, 4.1, 4], [0.96, -2.8, 4.8, 2],
      [1.42, 2.6, 3.7, 3], [1.94, -6.2, 1.6, 1], [2.34, 5.9, 2.1, 0],
      [2.82, -0.5, 5.2, 4], [3.22, 3.8, 5.1, 2], [3.65, -4.1, 4.5, 3],
      [4.16, 6.2, 3.6, 1], [4.7, -6.4, 3.2, 4], [5.18, 1.4, 5.3, 0],
      [5.76, -3.4, 5.1, 2], [6.38, 4.5, 4.6, 3], [7.05, 0, 5.5, 1],
      [8.0, -5.2, 4.2, 0], [8.38, 5.2, 4.2, 4], [8.85, 0, 5.7, 3]
    ];

    this.setupRenderer();
    this.createStars();
    this.createNebula();
    this.createHeart();
    this.createRings();
    this.bindEvents();
    this.animate = this.animate.bind(this);
    this.frame = requestAnimationFrame(this.animate);
  }

  setupRenderer() {
    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 100);
    this.camera.position.set(0, 0.25, 15.8);

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: "high-performance"
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.root.appendChild(this.renderer.domElement);

    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.bokehPass = new BokehPass(this.scene, this.camera, {
      focus: 15.7,
      aperture: 0.000055,
      maxblur: 0.0055
    });
    this.composer.addPass(this.bokehPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      1.42,
      0.72,
      0.02
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  createStars() {
    const count = window.innerWidth < 700 ? 900 : 1700;
    const positions = new Float32Array(count * 3);
    const geometry = new THREE.BufferGeometry();

    for (let i = 0; i < count; i += 1) {
      const offset = i * 3;
      positions[offset] = (Math.random() - 0.5) * 34;
      positions[offset + 1] = (Math.random() - 0.5) * 22;
      positions[offset + 2] = -18 + Math.random() * 20;
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    setParticleAttributes(geometry, count, (color, index) => {
      if (index % 11 === 0) color.setRGB(0.4, 1.5, 2.1);
      else if (index % 17 === 0) color.setRGB(2.0, 0.35, 1.2);
      else color.setRGB(0.7, 0.72, 0.95);
    });

    this.starMaterial = makeParticleMaterial(0.065, 0.55);
    this.stars = new THREE.Points(geometry, this.starMaterial);
    this.scene.add(this.stars);
  }

  createNebula() {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, "rgba(255,75,187,0.25)");
    gradient.addColorStop(0.32, "rgba(82,40,182,0.12)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 256, 256);
    const texture = new THREE.CanvasTexture(canvas);

    this.nebula = new THREE.Group();
    for (let i = 0; i < 7; i += 1) {
      const material = new THREE.SpriteMaterial({
        map: texture,
        color: i % 2 ? 0xff47bb : 0x2f9fff,
        transparent: true,
        opacity: 0.08 + Math.random() * 0.07,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 9, -4 - Math.random() * 8);
      const scale = 7 + Math.random() * 7;
      sprite.scale.set(scale, scale, 1);
      this.nebula.add(sprite);
    }
    this.scene.add(this.nebula);
  }

  createHeart() {
    const count = window.innerWidth < 700 ? 6200 : 11200;
    this.heartCount = count;
    this.heartStart = new Float32Array(count * 3);
    this.heartTarget = new Float32Array(count * 3);
    this.heartPositions = new Float32Array(count * 3);
    const geometry = new THREE.BufferGeometry();

    for (let i = 0; i < count; i += 1) {
      const offset = i * 3;
      const theta = Math.random() * Math.PI * 2;
      const fill = Math.sqrt(Math.random());
      const edgeNoise = 0.93 + Math.random() * 0.13;
      const outlineX = 16 * Math.pow(Math.sin(theta), 3);
      const outlineY = 13 * Math.cos(theta) - 5 * Math.cos(2 * theta) - 2 * Math.cos(3 * theta) - Math.cos(4 * theta);
      const thickness = (1.15 - fill * 0.6) * (Math.random() - 0.5) * 1.75;

      this.heartTarget[offset] = outlineX * 0.225 * fill * edgeNoise;
      this.heartTarget[offset + 1] = outlineY * 0.225 * fill * edgeNoise - 0.15;
      this.heartTarget[offset + 2] = thickness;

      const radius = 4.5 + Math.random() * 7.5;
      const azimuth = Math.random() * Math.PI * 2;
      const elevation = Math.asin(Math.random() * 2 - 1);
      this.heartStart[offset] = Math.cos(azimuth) * Math.cos(elevation) * radius;
      this.heartStart[offset + 1] = Math.sin(elevation) * radius;
      this.heartStart[offset + 2] = Math.sin(azimuth) * Math.cos(elevation) * radius;

      this.heartPositions[offset] = this.heartStart[offset];
      this.heartPositions[offset + 1] = this.heartStart[offset + 1];
      this.heartPositions[offset + 2] = this.heartStart[offset + 2];
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(this.heartPositions, 3));
    setParticleAttributes(geometry, count, (color, index) => {
      const mix = Math.random();
      if (index % 29 === 0) color.setRGB(2.7, 2.4, 3.0);
      else if (mix < 0.56) color.setRGB(2.4, 0.1 + mix * 0.3, 1.25 + mix * 0.45);
      else color.setRGB(0.12, 1.15 + mix * 0.38, 2.55);
    });

    this.heartMaterial = makeParticleMaterial(window.innerWidth < 700 ? 0.105 : 0.085, 0);
    this.heart = new THREE.Points(geometry, this.heartMaterial);
    this.heart.frustumCulled = false;
    this.heartGroup = new THREE.Group();
    this.heartGroup.add(this.heart);
    this.scene.add(this.heartGroup);
  }

  createRings() {
    this.ringGroup = new THREE.Group();
    const ringSpecs = [
      { count: 2600, inner: 4.35, outer: 5.65, opacity: 0.85 },
      { count: 1050, inner: 5.85, outer: 6.2, opacity: 0.54 }
    ];
    this.ringMaterials = [];

    ringSpecs.forEach((spec, ringIndex) => {
      const positions = new Float32Array(spec.count * 3);
      const geometry = new THREE.BufferGeometry();
      for (let i = 0; i < spec.count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const radius = spec.inner + Math.random() * (spec.outer - spec.inner);
        const offset = i * 3;
        positions[offset] = Math.cos(angle) * radius;
        positions[offset + 1] = (Math.random() - 0.5) * (ringIndex ? 0.06 : 0.16);
        positions[offset + 2] = Math.sin(angle) * radius;
      }
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      setParticleAttributes(geometry, spec.count, (color, index) => {
        if (index % 19 === 0) color.setRGB(3.1, 2.8, 1.5);
        else color.setRGB(2.3, 1.35 + Math.random() * 0.55, 0.22);
      });
      const material = makeParticleMaterial(ringIndex ? 0.075 : 0.09, 0);
      const points = new THREE.Points(geometry, material);
      points.rotation.y = ringIndex * 0.22;
      this.ringMaterials.push({ material, targetOpacity: spec.opacity });
      this.ringGroup.add(points);
    });

    this.ringGroup.rotation.x = 1.12;
    this.ringGroup.rotation.z = -0.12;
    this.scene.add(this.ringGroup);
  }

  bindEvents() {
    const canvas = this.renderer.domElement;
    this.onResize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height);
      this.composer.setSize(width, height);
    };

    canvas.addEventListener("pointerdown", (event) => {
      this.isDragging = true;
      this.dragDistance = 0;
      this.lastPointer = { x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener("pointermove", (event) => {
      this.pointerTarget.x = event.clientX / window.innerWidth * 2 - 1;
      this.pointerTarget.y = -(event.clientY / window.innerHeight * 2 - 1);
      if (!this.isDragging) return;

      const dx = event.clientX - this.lastPointer.x;
      const dy = event.clientY - this.lastPointer.y;
      this.dragDistance += Math.abs(dx) + Math.abs(dy);
      this.dragTarget.y += dx * 0.006;
      this.dragTarget.x = THREE.MathUtils.clamp(this.dragTarget.x + dy * 0.004, -0.55, 0.7);
      this.lastPointer = { x: event.clientX, y: event.clientY };
    });

    const endPointer = (event) => {
      if (!this.isDragging) return;
      if (this.dragDistance < 12 && this.active && this.elapsed > 1) {
        const x = (event.clientX / window.innerWidth * 2 - 1) * 7.2;
        const y = (1 - event.clientY / window.innerHeight * 2) * 4.2 + 0.7;
        this.launchFirework(x, THREE.MathUtils.clamp(y, -0.5, 5.7));
      }
      this.isDragging = false;
    };

    canvas.addEventListener("pointerup", endPointer);
    canvas.addEventListener("pointercancel", endPointer);
    window.addEventListener("resize", this.onResize);
  }

  launchFirework(x, y, paletteIndex = null) {
    const index = paletteIndex === null
      ? Math.floor(Math.random() * this.palette.length)
      : paletteIndex;
    this.fireworks.push(new Firework(this.scene, x, y, this.palette[index], this.sound));
  }

  updateHeart(elapsed) {
    const formation = smoothstep(0.15, reduceMotion ? 2.4 : 7.1, elapsed);
    const eased = 1 - Math.pow(1 - formation, 3);
    const positions = this.heart.geometry.attributes.position.array;

    if (formation < 1) {
      for (let i = 0; i < this.heartCount; i += 1) {
        const offset = i * 3;
        const sx = this.heartStart[offset];
        const sy = this.heartStart[offset + 1];
        const sz = this.heartStart[offset + 2];
        const swirl = eased * 2.2 + i * 0.00011;
        const cos = Math.cos(swirl);
        const sin = Math.sin(swirl);
        const rotatedX = sx * cos - sz * sin;
        const rotatedZ = sx * sin + sz * cos;
        positions[offset] = THREE.MathUtils.lerp(rotatedX, this.heartTarget[offset], eased);
        positions[offset + 1] = THREE.MathUtils.lerp(sy, this.heartTarget[offset + 1], eased);
        positions[offset + 2] = THREE.MathUtils.lerp(rotatedZ, this.heartTarget[offset + 2], eased);
      }
      this.heart.geometry.attributes.position.needsUpdate = true;
    }

    this.heartMaterial.uniforms.uOpacity.value = smoothstep(0, 1.2, elapsed) * 0.93;
    const pulse = 1 + Math.sin(elapsed * 1.85) * 0.021 * formation;
    this.heartGroup.scale.setScalar(pulse);

    const ringFormation = smoothstep(3.25, reduceMotion ? 3.8 : 7.7, elapsed);
    this.ringMaterials.forEach(({ material, targetOpacity }) => {
      material.uniforms.uOpacity.value = ringFormation * targetOpacity;
    });
  }

  start() {
    this.fireworks.forEach((firework) => firework.dispose());
    this.fireworks = [];
    this.scheduleIndex = 0;
    this.active = true;
    this.startTime = performance.now();
    this.clock.getDelta();
    this.heartMaterial.uniforms.uOpacity.value = 0;
    this.ringMaterials.forEach(({ material }) => {
      material.uniforms.uOpacity.value = 0;
    });
    this.heart.geometry.attributes.position.array.set(this.heartStart);
    this.heart.geometry.attributes.position.needsUpdate = true;
  }

  stop() {
    this.active = false;
    this.fireworks.forEach((firework) => firework.dispose());
    this.fireworks = [];
  }

  animate(timeMs) {
    this.frame = requestAnimationFrame(this.animate);
    if (!this.active) return;

    const delta = Math.min(this.clock.getDelta(), 0.033);
    this.elapsed = (timeMs - this.startTime) / 1000;
    const time = timeMs / 1000;

    while (this.scheduleIndex < this.schedule.length && this.elapsed >= this.schedule[this.scheduleIndex][0]) {
      const [, x, y, colorIndex] = this.schedule[this.scheduleIndex];
      this.launchFirework(x, y, colorIndex);
      this.scheduleIndex += 1;
    }

    this.updateHeart(this.elapsed);
    this.fireworks.forEach((firework) => firework.update(delta, time));
    this.fireworks = this.fireworks.filter((firework) => !firework.dead);

    this.pointer.lerp(this.pointerTarget, 0.035);
    this.dragRotation.lerp(this.dragTarget, 0.08);
    this.camera.position.x += (this.pointer.x * 0.48 - this.camera.position.x) * 0.035;
    this.camera.position.y += (0.25 + this.pointer.y * 0.26 - this.camera.position.y) * 0.035;
    this.camera.lookAt(0, 0.15, 0);

    this.heartGroup.rotation.x = this.dragRotation.x + Math.sin(time * 0.3) * 0.035;
    this.heartGroup.rotation.y = this.dragRotation.y + Math.sin(time * 0.22) * 0.13;
    this.ringGroup.rotation.y += delta * 0.1;
    this.ringGroup.rotation.z = -0.12 + Math.sin(time * 0.24) * 0.04;
    this.stars.rotation.y += delta * 0.0026;
    this.nebula.rotation.z += delta * 0.003;

    this.heartMaterial.uniforms.uTime.value = time;
    this.starMaterial.uniforms.uTime.value = time;
    this.ringMaterials.forEach(({ material }, index) => {
      material.uniforms.uTime.value = time * (1 + index * 0.13);
    });

    this.composer.render();
  }
}

const textParticles = new TextParticleScene(document.getElementById("text-particles"));

async function ensureUniverse() {
  if (universe) return universe;
  loader.classList.add("loader-visible");
  await wait(30);
  universe = new LoveUniverse(document.getElementById("three-root"), soundscape);
  loader.classList.remove("loader-visible");
  return universe;
}

async function playSequence() {
  if (sequenceRunning) return;
  sequenceRunning = true;
  startButton.disabled = true;

  if (!soundscape) soundscape = new Soundscape();
  soundscape.resume();

  showStage("");
  const universePromise = ensureUniverse();
  await wait(reduceMotion ? 250 : 720);

  showStage("intro");
  await wait(3000);

  showStage("wish");
  textParticles.start();
  await wait(3000);

  textParticles.stop();
  await universePromise;
  showStage("universe");
  universe.start();
  sequenceRunning = false;
}

startButton.addEventListener("click", playSequence);

replayButton.addEventListener("click", () => {
  if (sequenceRunning) return;
  universe?.stop();
  textParticles.stop();
  startButton.disabled = false;
  showStage("welcome");
});
