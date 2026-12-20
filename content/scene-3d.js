// Coordinates are CSS pixels in the plane of the page. +Z points toward the viewer.
(() => {
  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    unit: (a) => V.mul(a, 1 / (Math.hypot(...a) || 1)),
    mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    project(p, w, h) {
      const k = 1 / (1 - p[2] / (2.8 * Math.max(w, h)));
      return [w / 2 + (p[0] - w / 2) * k, h / 2 + (p[1] - h / 2) * k];
    }
  };
  window.__spiderVectors = V;

  // The same indexed surface of revolution is instanced with a different
  // local coordinate frame for each limb, silk segment and ellipsoid.
  const vertex = `#version 300 es
    layout(location=0) in vec3 point;
    layout(location=1) in vec3 origin;
    layout(location=2) in vec3 axisX;
    layout(location=3) in vec3 axisY;
    layout(location=4) in vec3 axisZ;
    layout(location=5) in vec3 pigment;
    layout(location=6) in vec3 params;
    uniform vec2 viewport;
    uniform bool shadow;
    out vec3 normal, local, color;
    out float opacity, height;
    flat out int kind;
    void main() {
      kind = int(params.x);
      opacity = params.y;
      color = pigment;
      local = point;
      bool tube = params.z >= 0.;
      float scale = tube ? mix(1., params.z, point.z*.5+.5) : 1.;
      vec3 p = origin + (axisX*point.x + axisY*point.y)*scale + axisZ*point.z;
      vec3 n = axisX*point.x/dot(axisX,axisX) + axisY*point.y/dot(axisY,axisY);
      normal = normalize(tube ? n : n+axisZ*point.z/dot(axisZ,axisZ));
      height = p.z;
      if (shadow) {
        p.xy += vec2(.095,.165)*max(p.z,0.);
        // Offset depth without changing the camera projection of a shadow.
        gl_Position=vec4((p.xy/viewport-.5)*vec2(2.,-2.),.69-p.z*.001,1.-p.z/(max(viewport.x,viewport.y)*2.8));
        return;
      }
      float lens = max(viewport.x,viewport.y)*2.8;
      gl_Position = vec4((p.xy/viewport-.5)*vec2(2.,-2.), -p.z/512., 1.-p.z/lens);
    }`;

  const fragment = `#version 300 es
    precision highp float;
    in vec3 normal, local, color;
    in float opacity, height;
    flat in int kind;
    uniform bool shadow;
    out vec4 pixel;
    float grain(vec3 p) {
      vec3 q = fract(floor(p)*vec3(.1031,.11369,.13787));
      q += dot(q,q.yzx+19.19);
      return fract((q.x+q.y)*q.z);
    }
    float band(float v) { return exp(-v*v); }
    void main() {
      vec3 n = normalize(normal);
      if (shadow) {
        pixel = vec4(.05,.027,.012,opacity*(.06+.22*max(n.z,0.))*exp(-max(0.,height)*.011));
        return;
      }
      vec3 c = color;
      float gloss = .32;
      float x = abs(local.x), y = local.y;
      float noise = grain(local*87.);
      if (kind==8 || kind==10) {
        float rim = pow(max(dot(n,vec3(-.3,-.44,.846)),0.),8.);
        float sheen = .68+.32*max(n.z,0.);
        float sparkle = .11*noise+.055*sin(height*.31);
        pixel = vec4(c*sheen + vec3(.24,.22,.18)*rim,opacity*(.94+sparkle));
        return;
      }
      if (kind==1 || kind==2) {
        float fleck = grain(local*26.)*.55+noise*.45;
        float t = y+.04*sin(x*21.)+.088*(fleck-.5);
        float edge = band((x-.43-.115*cos(15.*t)-.06*sin(32.*t)+.21*t)/.083);
        float chevron = pow(.5+.5*cos((t-.52*x)*24.),4.)*clamp((.68-x)*4.,0.,1.);
        float pits = band((x-.24)/.07)*(band((t-.12)/.08)+band((t+.29)/.08));
        if (kind==1) {
          c = mix(c,vec3(.73,.6,.43),clamp(.02+.58*edge+.46*chevron+.38*fleck+.14*x-.86*pits,0.,1.));
          gloss = .19;
        } else {
          c += vec3(.78,.59,.34)*(band((t+.8-.6*x*x)/.092)+.68*edge*max(-t,0.)+.11*pow(noise,5.));
          gloss = .91;
        }
        if(kind==1) {
          float crossMark = band(x/.105)*band((t+.24)/.56)+band((t+.29)/.078)*band(x/.49);
          c = mix(c,vec3(.89,.82,.68),clamp(crossMark*(.35+fleck),0.,1.));
          c *= .82+.24*noise+.08*sin((x+.16*t*t)*274.+noise*4.);
        }
      } else if(kind==11) {
        float stripe = band((x-.41+.14*y)/.16);
        float chevron = pow(.5+.5*cos((y-.69*x)*27.),3.);
        c = mix(vec3(.096,.067,.054),vec3(.72,.58,.36),.68*stripe+.19*noise+.29*chevron);
        gloss=.23;
      } else if (kind==3 || kind==4) {
        float stripe = band((x-.67+.14*y)/.105)+.7*band(x/.14);
        float groove = pow(.5+.5*cos(atan(y-.24,x)*13.+2.*x+noise*2.),3.);
        float fuzz = grain(vec3(x*126.,(y+.3*x*x)*52.,local.z*41.));
        c *= (.91-.51*groove+.29*fuzz)*(1.-.65*smoothstep(.1,.48,y));
        c += vec3(.45,.36,.24)*stripe*fuzz*(kind==3 ? .82 : .15);
        c *= 1.-.47*smoothstep(.39,.8,-y);
        gloss = kind==3 ? .36 : .78;
      } else if (kind==5 || kind==6) {
        float v = local.z + .14*(noise-.5)+.06*sin(local.x*9.);
        float ring = band((v+.48)*4.)+.82*band((v-.52)*5.);
        c = c*(.92-.48*pow(abs(local.z),4.)) + vec3(.26,.18,.105)*ring*(kind==5 ? .97 : .18);
        c *= .68+.42*noise+.22*grain(local*17.);
        gloss = kind==5 ? .37 : .8;
      } else if(kind==12) {
        float groove = band((fract((y+.19*x*x)*3.1)-.5)*8.);
        c *= .74+.32*noise-.52*groove;
        c += vec3(.04,.15,.12)*pow(1.-abs(n.z),2.);
        gloss = .98;
      } else if(kind==13) {
        c *= .63+.45*grain(local*23.);
        gloss = .67;
      } else if(kind==14) {
        c += .09*cos(vec3(1.,2.,3.)+n.z*9.+y*2.);
        gloss = 1.1;
      } else if(kind==7) {
        gloss = 1.8;
      } else if(kind==9) {
        c *= .65+.47*noise+.14*sin((y+.35*x)*92.+noise*7.);
        gloss = .14;
      }
      vec3 b = normalize(n+(noise-.5)*(kind==7 ? .01 : .12));
      float spec = max(dot(b,normalize(vec3(-.29,-.35,.89))),0.);
      float edge = max(dot(b,normalize(vec3(.86,.16,.485))),0.);
      float key = .41+.79*max(dot(b,vec3(-.54,-.56,.63)),0.);
      vec3 light = vec3(.76,.81,.87)*gloss*(.26*pow(spec,16.)+1.1*pow(spec,95.)+.56*pow(edge,24.));
      float rim = pow(1.-clamp(n.z,0.,1.),2.4);
      vec3 edgeLight=vec3(.44,.4,.34)*rim*(.53+.47*max(-n.x,0.));
      pixel = vec4(c*key*(.82+.36*noise)+light+edgeLight,opacity);
    }`;

  class Batch {
    constructor(gl, sides, rings, sphere) {
      const vertices = [],
        indices = [];
      for (let i = 0; i <= rings; i++) {
        const r = sphere ? Math.sin((i * Math.PI) / rings) : 1;
        const z = sphere ? Math.cos((i * Math.PI) / rings) : 1 - (2 * i) / rings;
        for (let j = 0; j < sides; j++) {
          const a = (j * 2 * Math.PI) / sides;
          vertices.push(r * Math.cos(a), r * Math.sin(a), z);
          if (i === rings) continue;
          const p = i * sides + j,
            q = i * sides + ((j + 1) % sides);
          indices.push(p, p + sides, q, q, p + sides, q + sides);
        }
      }
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      this.vertex = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vertex);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      this.index = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
      this.length = indices.length;
      this.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      for (let i = 1; i <= 6; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 72, (i - 1) * 12);
        gl.vertexAttribDivisor(i, 1);
      }
      this.data = new Float32Array(18 * 256);
      this.count = 0;
    }

    add(center, x, y, z, color, kind, alpha, taper) {
      const offset = this.count++ * 18;
      if (offset >= this.data.length) {
        const bigger = new Float32Array(this.data.length * 2);
        bigger.set(this.data);
        this.data = bigger;
      }
      const d = this.data;
      d.set(center, offset);
      d.set(x, offset + 3);
      d.set(y, offset + 6);
      d.set(z, offset + 9);
      d.set(color, offset + 12);
      d[offset + 15] = kind;
      d[offset + 16] = alpha;
      d[offset + 17] = taper;
    }

    draw(gl, upload = true) {
      if (!this.count) return;
      gl.bindVertexArray(this.vao);
      if (upload) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.STREAM_DRAW, 0, this.count * 18);
      }
      gl.drawElementsInstanced(gl.TRIANGLES, this.length, gl.UNSIGNED_SHORT, 0, this.count);
    }

    dispose(gl) {
      for (const buffer of [this.index, this.vertex, this.buffer]) gl.deleteBuffer(buffer);
      gl.deleteVertexArray(this.vao);
    }
  }

  // Keep the articulated model, paths and gestures when WebGL is unavailable.
  // Use projected primitives, with simpler lighting on the 2D canvas.
  class CanvasScene {
    constructor(canvas) {
      this.ctx = canvas.getContext('2d');
    }

    color(c, light = 1) {
      return 'rgb(' + c.map(channel => Math.round(channel * 255 * light)).join(',') + ')';
    }

    tube(a, b, r, tip, c, kind, alpha = 1) {
      const ctx = this.ctx;
      const p = V.project(a, this.width, this.height);
      const q = V.project(b, this.width, this.height);
      ctx.lineWidth = Math.max(0.1, r + tip);
      ctx.strokeStyle = this.color(c, kind === 5 ? 1.32 : 1);
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.beginPath();
      ctx.moveTo(...p);
      ctx.lineTo(...q);
      ctx.stroke();
    }

    ball(p, radius, c, kind, alpha = 1) {
      const ctx = this.ctx;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = this.color(c);
      ctx.beginPath();
      ctx.arc(...V.project(p, this.width, this.height), radius, 0, 2 * Math.PI);
      ctx.fill();
    }

    ellipsoid(p, x, y, z, c, kind, alpha = 1) {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(...V.project(p, this.width, this.height));
      ctx.rotate(Math.atan2(x[1], x[0]));
      ctx.scale(Math.hypot(...x), Math.hypot(...y));
      const gradient = ctx.createRadialGradient(-0.32, -0.27, 0, 0, 0, 1);
      gradient.addColorStop(0, this.color(c, 2.15));
      gradient.addColorStop(0.35, this.color(c, 1.34));
      gradient.addColorStop(1, this.color(c, 0.48));
      ctx.fillStyle = gradient;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      if (kind === 1 || kind === 11) {
        ctx.strokeStyle = '#ac8c63';
        ctx.lineWidth = 0.094;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(-0.52, i * 0.29 + 0.18);
          ctx.lineTo(0, i * 0.29 - 0.1);
          ctx.lineTo(0.52, i * 0.29 + 0.18);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  class Scene3D {
    constructor(overlay, webs, spiders, dust) {
      this.dust = dust;
      this.webs = webs;
      this.spiders = spiders;
      this.canvas = document.createElement('canvas');
      this.canvas.id = 'spiderweb-scene-3d';
      overlay.container.appendChild(this.canvas);
      this.gl = this.canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        depth: true
      });
      if (!this.gl) {
        this.flat = new CanvasScene(this.canvas);
        return;
      }
      this.canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
      this.canvas.addEventListener('webglcontextrestored', () => {
        if (this.canvas.isConnected) this._init();
      });
      this._init();
    }

    _init() {
      const gl = this.gl;
      const program = (this.program = gl.createProgram());
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment]
      ]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      this.viewport = gl.getUniformLocation(program, 'viewport');
      this.shadow = gl.getUniformLocation(program, 'shadow');
      this.bodies = new Batch(gl, 36, 24, true);
      this.joints = new Batch(gl, 12, 8, true);
      this.limbs = new Batch(gl, 14, 1, false);
      this.fibres = new Batch(gl, 5, 1, false);
      this.batches = [this.bodies, this.joints, this.limbs, this.fibres];
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.frontFace(gl.CW);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.drawn = false;
    }

    onResize(w, h) {
      this.width = w;
      this.height = h;
      // Additional sampling on the page keeps fine wires visible. The
      // small settings preview already renders above its display size.
      const density = this.webs.settings._preview ? 1 : Math.max(1.5, window.devicePixelRatio || 1);
      this.ratio = Math.min(2, density, Math.sqrt(4000000 / (w * h)));
      this.canvas.width = Math.round(w * this.ratio);
      this.canvas.height = Math.round(h * this.ratio);
      if (this.flat) {
        this.flat.width = w;
        this.flat.height = h;
        this.flat.ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
        this.flat.ctx.lineCap = 'round';
      }
      this.drawn = false;
    }

    ellipsoid(p, x, y, z, color, kind, alpha = 1) {
      const batch = kind <= 4 || kind === 9 || kind === 11 ? this.bodies : this.joints;
      batch.add(p, x, y, z, color, kind, alpha, -1);
    }

    ball(p, r, color, kind, alpha = 1) {
      this.joints.add(p, [r, 0, 0], [0, r, 0], [0, 0, r], color, kind, alpha, -1);
    }

    tube(a, b, r, endRadius, color, kind, alpha = 1) {
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        dz = b[2] - a[2];
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 0.001) return;
      const thin = kind === 8 || kind === 10;
      if (thin && r * this.ratio < 0.56) {
        const k = (r * this.ratio) / 0.56;
        alpha *= k;
        r /= k;
        endRadius /= k;
      }
      const planar = Math.hypot(dx, dy);
      const x = planar > 0.001 ? [(-dy * r) / planar, (dx * r) / planar, 0] : [r, 0, 0];
      const y = [(-dz * x[1]) / len, (dz * x[0]) / len, (dx * x[1] - dy * x[0]) / len];
      (thin ? this.fibres : this.limbs).add(
        [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
        x,
        y,
        [dx / 2, dy / 2, dz / 2],
        color,
        kind,
        alpha,
        endRadius / r
      );
    }

    render() {
      const gl = this.gl;
      if (gl?.isContextLost()) return;
      if (
        this.webs.reducedMotion &&
        this.drawn &&
        this.revision === this.webs.revision &&
        this.count === this.spiders.spiders.length
      )
        return;
      if (this.flat) {
        this.flat.ctx.clearRect(0, 0, this.width, this.height);
        this.webs.buildGeometry(this.flat);
        this.spiders.buildGeometry(this.flat);
        this.drawn = true;
        this.count = this.spiders.spiders.length;
        this.revision = this.webs.revision;
        return;
      }
      if (!gl) return;
      for (const batch of this.batches) batch.count = 0;
      this.dust.buildGeometry(this);
      this.webs.buildGeometry(this);
      this.spiders.buildGeometry(this);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.program);
      gl.uniform2f(this.viewport, this.width, this.height);
      gl.uniform1i(this.shadow, 1);
      const solid = [this.bodies, this.joints, this.limbs];
      for (const batch of solid) batch.draw(gl);
      gl.uniform1i(this.shadow, 0);
      for (const batch of solid) batch.draw(gl, false);
      // Transparent strands are depth-tested against the articulated bodies.
      gl.depthMask(false);
      this.fibres.draw(gl);
      gl.depthMask(true);
      this.drawn = true;
      this.count = this.spiders.spiders.length;
      this.revision = this.webs.revision;
    }

    dispose() {
      if (!this.gl) return;
      for (const batch of this.batches) batch.dispose(this.gl);
      this.gl.deleteProgram(this.program);
      this.gl.getExtension('WEBGL_lose_context')?.loseContext();
      this.gl = null;
    }
  }
  window.__spiderScene3D = Scene3D;
})();
