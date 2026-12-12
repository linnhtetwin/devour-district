'use strict';

function createTerrainRenderer(canvas, atlas, tileWidth, tileHeight) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;

  const program = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER, `
      attribute vec2 position;
      attribute vec2 texCoord;
      uniform vec2 cameraOffset;
      uniform vec2 anchor;
      uniform vec2 viewport;
      uniform vec4 basis;
      varying vec2 uv;
      void main() {
        vec2 screen = anchor + mat2(basis.xy, basis.zw) * (position - cameraOffset);
        gl_Position = vec4(screen.x * 2.0 / viewport.x - 1.0,
          1.0 - screen.y * 2.0 / viewport.y, 0.0, 1.0);
        uv = texCoord;
      }
    `],
    [gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform sampler2D surface;
      uniform vec4 tint;
      varying vec2 uv;
      void main() {
        vec3 color = texture2D(surface, uv).rgb;
        gl_FragColor = vec4(mix(color, tint.rgb, tint.a), 1.0);
      }
    `],
  ];
  for (const [type, source] of shaders) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  const position = gl.getAttribLocation(program, 'position');
  const texCoord = gl.getAttribLocation(program, 'texCoord');
  gl.enableVertexAttribArray(position);
  gl.enableVertexAttribArray(texCoord);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 16, 0);
  gl.vertexAttribPointer(texCoord, 2, gl.FLOAT, false, 16, 8);

  const cameraOffset = gl.getUniformLocation(program, 'cameraOffset');
  const anchor = gl.getUniformLocation(program, 'anchor');
  const viewport = gl.getUniformLocation(program, 'viewport');
  const basis = gl.getUniformLocation(program, 'basis');
  const tint = gl.getUniformLocation(program, 'tint');
  gl.clearColor(70 / 255, 73 / 255, 77 / 255, 1);
  let vertices = new Float32Array(0);
  let count = 0;

  return {
    setBlocks(blocks, bounds) {
      count = blocks.size * 6;
      if (vertices.length < count * 4) vertices = new Float32Array(count * 4);
      let offset = 0;
      for (const block of blocks.values()) {
        const left = block.x - bounds.x;
        const top = block.y - bounds.y;
        const right = left + tileWidth;
        const bottom = top + tileHeight;
        const u0 = (block.tile.x + .5) / atlas.width;
        const u1 = (block.tile.x + tileWidth - .5) / atlas.width;
        const v0 = (block.tile.y + .5) / atlas.height;
        const v1 = (block.tile.y + tileHeight - .5) / atlas.height;
        vertices.set([left, top, u0, v0, right, top, u1, v0, left, bottom, u0, v1,
          left, bottom, u0, v1, right, top, u1, v0, right, bottom, u1, v1], offset);
        offset += 24;
      }
      gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, count * 4), gl.DYNAMIC_DRAW);
    },
    draw(projection, bounds, size, light) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(cameraOffset, projection.x - bounds.x, projection.y - bounds.y);
      gl.uniform2f(anchor, projection.anchorX, projection.anchorY);
      gl.uniform2f(viewport, size.width, size.height);
      gl.uniform4fv(basis, projection.basis);
      gl.uniform4f(tint, light.r / 255, light.g / 255, light.b / 255, light.amount);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    },
  };
}
