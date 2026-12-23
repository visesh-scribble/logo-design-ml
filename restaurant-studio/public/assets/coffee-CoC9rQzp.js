import{r}from"./client-yCjYLn3U.js";const U={veg:"photo-1601050690597-df0568f70950",indian:"photo-1585937421612-70a008356fbe",chinese:"photo-1585032226651-759b368d7246",bistro:"photo-1512621776951-a57141f2eefd",italian:"photo-1513104890138-7c749659a591",finedining:"photo-1414235077428-338989a2e8c0",cafe:"photo-1509042239860-f550ce710b93",burger:"photo-1568901346375-23c9450c58cd",other:"photo-1504674900247-0877df9cc836"},q="photo-1517248135467-4c7edcad34c4",D=(e,t)=>`https://images.unsplash.com/${e}?w=${t||400}&q=70&auto=format&fit=crop`;/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const E=e=>e==null?void 0:e.replace(/([a-z0-9])([A-Z])/g,"$1-$2").toLowerCase();/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function I(e,t,n=[]){if(t==null)throw new Error("[lucide]: iconNode is required when icon name is used");return{name:E(e),size:24,node:t,...n.length>0?{aliases:n}:{}}}/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const P=e=>{let t="",n=!1;for(const o of e){if(o==="-"||o==="_"||o<=" "){n=t.length>0;continue}t.length===0?t+=o.toLowerCase():t+=n?o.toUpperCase():o,n=!1}return t};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const $=e=>{const t=P(e);return t.charAt(0).toUpperCase()+t.slice(1)};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const S=(...e)=>{const t=new Set;for(const n of e)if(typeof n=="string")for(const o of n.split(/\s+/))o&&t.add(o);return[...t].join(" ")};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const c={xmlns:"http://www.w3.org/2000/svg",width:24,height:24,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":2,"stroke-linecap":"round","stroke-linejoin":"round"};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function x(e){return e!=null}function j(e,t={}){var b,w;const n=t.attributeNames??{},o=s=>n[s]??s,a=e.size??e.width??c.width,d=e.size??e.height??c.height,u=((b=e.aliases)==null?void 0:b.filter(s=>typeof s=="string"&&s.trim()!=="").map(s=>`lucide-${s}`))??[],f=[...e.name?[`lucide-${e.name}`]:[],...u],i=((w=t.className)==null?void 0:w.split(" ").filter(Boolean))??[],k=t.includeDefaultClasses===!1?S(...i):S("lucide",...f,...i),N=t.absoluteStrokeWidth?Number(t.strokeWidth??c["stroke-width"])*Number(e.size??e.width??c.width)/Number(t.size??t.width??c.width):t.strokeWidth??c["stroke-width"];return["svg",{...Object.entries(c).reduce((s,[l,h])=>(s[o(l)]=h,s),{}),..."color"in t&&t.color&&{[o("stroke")]:t.color},..."size"in t&&x(t.size)&&{[o("width")]:t.size,[o("height")]:t.size},..."width"in t&&x(t.width)&&{[o("width")]:t.width},..."height"in t&&x(t.height)&&{[o("height")]:t.height},[o("stroke-width")]:N,...k&&{[o("class")]:k},[o("viewBox")]:`0 0 ${a} ${d}`,...t.hasA11yProp===!1?{[o("aria-hidden")]:"true"}:{},..."attributes"in t&&t.attributes},e.node.map(s=>{const[l,h,g]=s,C=t.nonScalingStroke?{[o("vector-effect")]:"non-scaling-stroke",...h}:h;return g?[l,C,g]:[l,C]})]}/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function B(e,t={}){return j(e,{...t,attributeNames:{...t.attributeNames,class:"className","stroke-width":"strokeWidth","stroke-linecap":"strokeLinecap","stroke-linejoin":"strokeLinejoin","vector-effect":"vectorEffect"}})}/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const R=e=>{if(e==null||typeof e!="object")return!1;for(const t in e)if(Object.prototype.hasOwnProperty.call(e,t)&&(t.startsWith("aria-")||t==="role"||t==="title")&&e[t]!=null)return!0;return!1},O=r.createContext({}),_=()=>r.useContext(O),H=r.forwardRef(({color:e,size:t,width:n,height:o,strokeWidth:a,absoluteStrokeWidth:d,nonScalingStroke:u,className:f="",children:i,iconNode:k=[],icon:N={node:k,aliases:[],size:24},...p},b)=>{const{size:w=24,strokeWidth:s=2,absoluteStrokeWidth:l=!1,nonScalingStroke:h=!1,color:g="currentColor",className:C=""}=_()??{},y=!!i||R(p),[v,A,z=[]]=B(N,{color:e??g,width:n??t??w,height:o??t??w,strokeWidth:a??s,absoluteStrokeWidth:d??l,nonScalingStroke:u??h,className:S(C,f),hasA11yProp:y,attributes:p});return r.createElement(v,{ref:b,...A},[...z.map(([W,L])=>r.createElement(W,L)),...Array.isArray(i)?i:[i]])});/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function M(e,t=[],n=[]){const o=typeof e=="string"?I(e,t,n):e,a=r.forwardRef(({className:d,...u},f)=>r.createElement(H,{ref:f,icon:o,className:d,...u}));return o.name&&(a.displayName=$(o.name)),a}/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const m={name:"coffee",size:24,node:[["path",{d:"M10 2v2",key:"7u0qdc"}],["path",{d:"M14 2v2",key:"6buw04"}],["path",{d:"M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1",key:"pwadti"}],["path",{d:"M6 2v2",key:"colzsn"}]]};m.node;const F=M(m);export{U as C,q as R,F as a,M as c,D as u};
