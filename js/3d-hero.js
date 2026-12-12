/* ==========================================================================
   ANJALI CREATIVE COLLECTION - 3D HERO VISUAL ENGINE (Three.js r128)
   Floating mint sphere, pastel geometric shapes, mouse parallax & scroll response.
   Pauses when tab is hidden and respects prefers-reduced-motion.
   ========================================================================== */

export function init3DHero(canvasId = 'hero-3d-canvas') {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  // 1. Accessibility Check: prefers-reduced-motion
  const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (mediaQuery.matches) {
    console.log('[3D Hero] Reduced motion requested. Skipping WebGL animation.');
    canvas.style.display = 'none';
    return;
  }

  // 2. WebGL Support Check
  function isWebGLAvailable() {
    try {
      const testCanvas = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl')));
    } catch (e) {
      return false;
    }
  }

  if (!isWebGLAvailable()) {
    console.warn('[3D Hero] WebGL not supported on this device. Fallback enabled.');
    canvas.style.display = 'none';
    return;
  }

  // 3. Ensure THREE.js is loaded
  if (typeof THREE === 'undefined') {
    console.warn('[3D Hero] THREE.js not found on window. Awaiting CDN load.');
    return;
  }

  const container = canvas.parentElement;
  let width = container.clientWidth || 500;
  let height = container.clientHeight || 560;

  // 4. Three.js Scene Setup
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
  camera.position.z = 18;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  // 5. Lighting (Soft studio lighting with palette tints)
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
  scene.add(ambientLight);

  const mainLight = new THREE.DirectionalLight(0xffffff, 0.9);
  mainLight.position.set(10, 15, 12);
  scene.add(mainLight);

  const blushRimLight = new THREE.PointLight(0xF0A9A1, 1.2, 50);
  blushRimLight.position.set(-12, -8, 8);
  scene.add(blushRimLight);

  const mintFillLight = new THREE.PointLight(0xCFE5BB, 1.4, 50);
  mintFillLight.position.set(12, 10, 6);
  scene.add(mintFillLight);

  // 6. Color Palette Materials
  const colors = {
    mint: 0xCFE5BB,
    blush: 0xF0A9A1,
    lavender: 0xD9D3FA,
    navy: 0x1E2A44,
    white: 0xFFFFFF
  };

  const createSmoothMat = (colorHex, roughness = 0.25, metalness = 0.1) => {
    return new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness,
      metalness,
      flatShading: false
    });
  };

  // Group for all floating objects
  const floatingGroup = new THREE.Group();
  scene.add(floatingGroup);

  // Central Mint Sphere (Soft backdrop with depth)
  const sphereGeo = new THREE.SphereGeometry(4.8, 64, 64);
  const sphereMat = createSmoothMat(colors.mint, 0.35, 0.05);
  const centralSphere = new THREE.Mesh(sphereGeo, sphereMat);
  centralSphere.position.set(0, 0, -2);
  floatingGroup.add(centralSphere);

  // Floating Geometries Array
  const floatingShapes = [];

  // Helper to add interactive floating shapes
  function addShape(geo, mat, pos, rotSpeed, floatSpeed, amp) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, pos.y, pos.z);
    floatingGroup.add(mesh);
    floatingShapes.push({
      mesh,
      rotX: rotSpeed.x,
      rotY: rotSpeed.y,
      rotZ: rotSpeed.z,
      initialY: pos.y,
      floatSpeed,
      amp
    });
  }

  // 1) Lavender Torus Ring (Top right)
  const torusGeo = new THREE.TorusGeometry(1.5, 0.42, 32, 64);
  addShape(
    torusGeo,
    createSmoothMat(colors.lavender, 0.2, 0.15),
    { x: 5.6, y: 3.8, z: 2 },
    { x: 0.008, y: 0.012, z: 0.004 },
    1.2,
    0.35
  );

  // 2) Blush Pink Soft Rounded Cube (Bottom left)
  const boxGeo = new THREE.BoxGeometry(1.6, 1.6, 1.6);
  addShape(
    boxGeo,
    createSmoothMat(colors.blush, 0.3, 0.1),
    { x: -5.4, y: -3.5, z: 1.5 },
    { x: 0.01, y: 0.015, z: 0 },
    1.0,
    0.4
  );

  // 3) Navy Accent Mini Sphere (Top left)
  const navySphereGeo = new THREE.SphereGeometry(0.85, 32, 32);
  addShape(
    navySphereGeo,
    createSmoothMat(colors.navy, 0.15, 0.3),
    { x: -4.8, y: 4.2, z: 3 },
    { x: 0.005, y: 0.005, z: 0 },
    1.5,
    0.3
  );

  // 4) Mint Orbiting Capsule / Small Sphere (Bottom right)
  const mintSmallGeo = new THREE.SphereGeometry(1.1, 32, 32);
  addShape(
    mintSmallGeo,
    createSmoothMat(colors.mint, 0.25, 0.1),
    { x: 5.8, y: -3.8, z: 2 },
    { x: 0.007, y: 0.009, z: 0 },
    0.8,
    0.45
  );

  // 5) Lavender Mini Torus (Background depth)
  const miniTorusGeo = new THREE.TorusGeometry(0.9, 0.25, 24, 48);
  addShape(
    miniTorusGeo,
    createSmoothMat(colors.lavender, 0.3, 0.1),
    { x: 2.5, y: -4.8, z: -1 },
    { x: 0.012, y: 0.008, z: 0.005 },
    1.3,
    0.25
  );

  // 7. Interactive Parallax Physics
  let mouseX = 0;
  let mouseY = 0;
  let targetMouseX = 0;
  let targetMouseY = 0;
  let scrollY = 0;
  let isRunning = true;

  function onMouseMove(e) {
    const rect = container.getBoundingClientRect();
    const x = e.clientX - (rect.left + rect.width / 2);
    const y = e.clientY - (rect.top + rect.height / 2);
    targetMouseX = (x / rect.width) * 2;
    targetMouseY = (y / rect.height) * 2;
  }

  window.addEventListener('mousemove', onMouseMove, { passive: true });

  window.addEventListener('scroll', () => {
    scrollY = window.scrollY;
  }, { passive: true });

  // 8. Visibility API: Pause when tab is inactive to save battery/resources
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      isRunning = false;
    } else {
      isRunning = true;
      requestAnimationFrame(animate);
    }
  });

  // 9. Resize Handling
  function onResize() {
    if (!container) return;
    width = container.clientWidth || 500;
    height = container.clientHeight || 560;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  }

  window.addEventListener('resize', onResize);

  // 10. Animation Loop
  let clock = new THREE.Clock();

  function animate() {
    if (!isRunning) return;
    requestAnimationFrame(animate);

    const elapsedTime = clock.getElapsedTime();

    // Smooth Lerp for mouse parallax
    mouseX += (targetMouseX - mouseX) * 0.05;
    mouseY += (targetMouseY - mouseY) * 0.05;

    // Camera gently tracks mouse & scroll
    camera.position.x = mouseX * 2.5;
    camera.position.y = -mouseY * 2.5 - Math.min(scrollY * 0.004, 3);
    camera.lookAt(0, 0, 0);

    // Central Sphere gentle breathing motion
    centralSphere.position.y = Math.sin(elapsedTime * 0.8) * 0.25;
    centralSphere.rotation.y = elapsedTime * 0.05;

    // Animate floating shapes
    floatingShapes.forEach((item) => {
      item.mesh.rotation.x += item.rotX;
      item.mesh.rotation.y += item.rotY;
      item.mesh.rotation.z += item.rotZ;
      item.mesh.position.y = item.initialY + Math.sin(elapsedTime * item.floatSpeed) * item.amp;
    });

    renderer.render(scene, camera);
  }

  animate();
}
