/*!
 * Photo Sphere Viewer / Dual Fisheye Adapter 5.15.1
 * @copyright 2015-2026 Damien "Mistic" Sorel
 * @licence MIT (https://opensource.org/licenses/MIT)
 */import{AbstractAdapter as v,CONSTANTS as f,PSVError as m,utils as y}from"@photo-sphere-viewer/core";import{Mesh as g,ShaderMaterial as x,SphereGeometry as P}from"three";var w=`varying vec3 vPos;
uniform sampler2D map;
uniform float opacity;

const float PI = 3.1415926535897932384626433832795;
const float C = 0.946; // Calibration factor for dual-fisheye disc mapping

void main() {
    vec3 dir = normalize(vPos);
    float r = sqrt(dir.x * dir.x + dir.y * dir.y);

    vec2 uv;
    if (dir.z > 0.0) {
        // Front hemisphere -> left half of the texture, centered at (0.25, 0.5)
        float correction = r > 0.0 ? acos(dir.z) / r * (2.0 / PI) : 1.0;
        uv.x = -dir.x * (C / 4.0) * correction + 0.25;
        uv.y =  dir.y * (C / 2.0) * correction + 0.5;
    } else {
        // Back hemisphere -> right half of the texture, centered at (0.75, 0.5)
        float correction = r > 0.0 ? acos(-dir.z) / r * (2.0 / PI) : 1.0;
        uv.x =  dir.x * (C / 4.0) * correction + 0.75;
        uv.y =  dir.y * (C / 2.0) * correction + 0.5;
    }

    gl_FragColor = texture2D(map, uv);
    gl_FragColor.a *= opacity;
}
`,_=`varying vec3 vPos;

void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,a=class c extends v{static withConfig(e){return[c,e]}constructor(e){super(e)}supportsTransition(){return!0}supportsPreload(){return!0}async loadTexture(e,r){if(typeof e!="string"&&(typeof e!="object"||!e.path))return Promise.reject(new m("Invalid panorama url, are you using the right adapter?"));let o;typeof e=="string"?o={path:e}:o={...e};const i=await this.viewer.textureLoader.loadImage(o.path,r?h=>this.viewer.textureLoader.dispatchProgress(h):null,o.path),s=y.createSizedTexture(i);return{panorama:e,texture:s}}createMesh(){const e=new P(f.SPHERE_RADIUS,32,16).scale(-1,1,1);e.rotateX(-Math.PI/2),e.rotateY(Math.PI);const r=new x({uniforms:{map:{value:null},opacity:{value:1}},vertexShader:_,fragmentShader:w,depthTest:!1,depthWrite:!1,transparent:!0});return new g(e,r)}setTexture(e,r){e.material.uniforms.map.value=r.texture}setTextureOpacity(e,r){e.material.uniforms.opacity.value=r}disposeTexture({texture:e}){e.dispose()}disposeMesh(e){e.geometry.dispose(),e.material.dispose()}};a.id="dual-fisheye",a.VERSION="5.15.1",a.supportsDownload=!0;var d=a;import{utils as T}from"@photo-sphere-viewer/core";import{AbstractAdapter as V,PSVError as u}from"@photo-sphere-viewer/core";import{VideoTexture as A}from"three";function C({src:t,withCredentials:e,muted:r,autoplay:o}){const i=document.createElement("video");return i.crossOrigin=e?"use-credentials":"anonymous",i.loop=!0,i.playsInline=!0,i.autoplay=o,i.muted=r,i.preload="metadata",t instanceof MediaStream?i.srcObject=t:i.src=t,i}var l=class extends V{constructor(t){super(t)}init(){super.init(),this.viewer.needsContinuousUpdate(!0)}destroy(){this.__removeVideo(),super.destroy()}supportsPreload(){return!1}supportsTransition(){return!1}async loadTexture(t){if(typeof t!="object"||!t.source)return Promise.reject(new u("Invalid panorama configuration, are you using the right adapter?"));if(!this.viewer.getPlugin("video"))return Promise.reject(new u("Video adapters require VideoPlugin to be loaded too."));const e=t.source instanceof HTMLVideoElement?t.source:C({src:t.source,withCredentials:this.viewer.config.withCredentials(t.source),muted:!0,autoplay:!1});await this.__videoLoadPromise(e);const r=new A(e);return{panorama:t,texture:r}}switchVideo(t){let e,r,o=!this.config.autoplay,i=this.config.muted,s=1;this.video&&({currentTime:e,duration:r,paused:o,muted:i,volume:s}=this.video),this.__removeVideo(),this.video=t.image,this.video.duration===r&&(this.video.currentTime=e),this.video.muted=i,this.video.volume=s,o||this.video.play()}setTextureOpacity(){}disposeTexture({texture:t}){t.dispose()}disposeMesh(t){t.geometry.dispose(),t.material.dispose()}__removeVideo(){this.video&&(this.video.pause(),this.video.remove(),delete this.video)}__videoLoadPromise(t){return new Promise((e,r)=>{const o=()=>{this.video&&t.duration===this.video.duration&&(t.currentTime=this.video.currentTime),e(),t.removeEventListener("loadedmetadata",o)},i=s=>{r(s),t.removeEventListener("error",i)};t.addEventListener("loadedmetadata",o),t.addEventListener("error",i)})}};l.supportsDownload=!1;var S=T.getConfigParser({autoplay:!1,muted:!1}),n=class p extends l{static withConfig(e){return[p,e]}constructor(e,r){super(e),this.config=S(r),this.adapter=new d(this.viewer)}destroy(){this.adapter.destroy(),delete this.adapter,super.destroy()}createMesh(){return this.adapter.createMesh()}setTexture(e,{texture:r}){e.material.uniforms.map.value=r,this.switchVideo(r)}};n.id="dual-fisheye-video",n.VERSION="5.15.1";var E=n;export{d as DualFisheyeAdapter,E as DualFisheyeVideoAdapter};
