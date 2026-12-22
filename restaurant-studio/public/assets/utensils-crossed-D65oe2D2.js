import{r}from"./client-yCjYLn3U.js";const H={veg:"photo-1601050690597-df0568f70950",indian:"photo-1585937421612-70a008356fbe",chinese:"photo-1585032226651-759b368d7246",bistro:"photo-1512621776951-a57141f2eefd",italian:"photo-1513104890138-7c749659a591",finedining:"photo-1414235077428-338989a2e8c0",cafe:"photo-1509042239860-f550ce710b93",burger:"photo-1568901346375-23c9450c58cd",other:"photo-1504674900247-0877df9cc836"},T="photo-1517248135467-4c7edcad34c4",F=(t,e)=>`https://images.unsplash.com/${t}?w=${e||400}&q=70&auto=format&fit=crop`;/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const E=t=>t==null?void 0:t.replace(/([a-z0-9])([A-Z])/g,"$1-$2").toLowerCase();/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function I(t,e,n=[]){if(e==null)throw new Error("[lucide]: iconNode is required when icon name is used");return{name:E(t),size:24,node:e,...n.length>0?{aliases:n}:{}}}/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const P=t=>{let e="",n=!1;for(const o of t){if(o==="-"||o==="_"||o<=" "){n=e.length>0;continue}e.length===0?e+=o.toLowerCase():e+=n?o.toUpperCase():o,n=!1}return e};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const _=t=>{const e=P(t);return e.charAt(0).toUpperCase()+e.slice(1)};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const N=(...t)=>{const e=new Set;for(const n of t)if(typeof n=="string")for(const o of n.split(/\s+/))o&&e.add(o);return[...e].join(" ")};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const c={xmlns:"http://www.w3.org/2000/svg",width:24,height:24,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":2,"stroke-linecap":"round","stroke-linejoin":"round"};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function y(t){return t!=null}function B(t,e={}){var b,k;const n=e.attributeNames??{},o=s=>n[s]??s,a=t.size??t.width??c.width,h=t.size??t.height??c.height,u=((b=t.aliases)==null?void 0:b.filter(s=>typeof s=="string"&&s.trim()!=="").map(s=>`lucide-${s}`))??[],f=[...t.name?[`lucide-${t.name}`]:[],...u],i=((k=e.className)==null?void 0:k.split(" ").filter(Boolean))??[],w=e.includeDefaultClasses===!1?N(...i):N("lucide",...f,...i),p=e.absoluteStrokeWidth?Number(e.strokeWidth??c["stroke-width"])*Number(t.size??t.width??c.width)/Number(e.size??e.width??c.width):e.strokeWidth??c["stroke-width"];return["svg",{...Object.entries(c).reduce((s,[l,d])=>(s[o(l)]=d,s),{}),..."color"in e&&e.color&&{[o("stroke")]:e.color},..."size"in e&&y(e.size)&&{[o("width")]:e.size,[o("height")]:e.size},..."width"in e&&y(e.width)&&{[o("width")]:e.width},..."height"in e&&y(e.height)&&{[o("height")]:e.height},[o("stroke-width")]:p,...w&&{[o("class")]:w},[o("viewBox")]:`0 0 ${a} ${h}`,...e.hasA11yProp===!1?{[o("aria-hidden")]:"true"}:{},..."attributes"in e&&e.attributes},t.node.map(s=>{const[l,d,g]=s,C=e.nonScalingStroke?{[o("vector-effect")]:"non-scaling-stroke",...d}:d;return g?[l,C,g]:[l,C]})]}/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function R(t,e={}){return B(t,{...e,attributeNames:{...e.attributeNames,class:"className","stroke-width":"strokeWidth","stroke-linecap":"strokeLinecap","stroke-linejoin":"strokeLinejoin","vector-effect":"vectorEffect"}})}/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const U=t=>{if(t==null||typeof t!="object")return!1;for(const e in t)if(Object.prototype.hasOwnProperty.call(t,e)&&(e.startsWith("aria-")||e==="role"||e==="title")&&t[e]!=null)return!0;return!1},M=r.createContext({}),O=()=>r.useContext(M),q=r.forwardRef(({color:t,size:e,width:n,height:o,strokeWidth:a,absoluteStrokeWidth:h,nonScalingStroke:u,className:f="",children:i,iconNode:w=[],icon:p={node:w,aliases:[],size:24},...m},b)=>{const{size:k=24,strokeWidth:s=2,absoluteStrokeWidth:l=!1,nonScalingStroke:d=!1,color:g="currentColor",className:C=""}=O()??{},v=!!i||U(m),[A,W,L=[]]=R(p,{color:t??g,width:n??e??k,height:o??e??k,strokeWidth:a??s,absoluteStrokeWidth:h??l,nonScalingStroke:u??d,className:N(C,f),hasA11yProp:v,attributes:m});return r.createElement(A,{ref:b,...W},[...L.map(([$,j])=>r.createElement($,j)),...Array.isArray(i)?i:[i]])});/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function x(t,e=[],n=[]){const o=typeof t=="string"?I(t,e,n):t,a=r.forwardRef(({className:h,...u},f)=>r.createElement(q,{ref:f,icon:o,className:h,...u}));return o.name&&(a.displayName=_(o.name)),a}/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const S={name:"coffee",size:24,node:[["path",{d:"M10 2v2",key:"7u0qdc"}],["path",{d:"M14 2v2",key:"6buw04"}],["path",{d:"M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1",key:"pwadti"}],["path",{d:"M6 2v2",key:"colzsn"}]]};S.node;const Z=x(S);/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const z={name:"utensils-crossed",size:24,node:[["path",{d:"m16 2-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8",key:"n7qcjb"}],["path",{d:"M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6l7.3 7.3c.7.7 2 .7 2.8 0L15 15Zm0 0 7 7",key:"d0u48b"}],["path",{d:"m2.1 21.8 6.4-6.3",key:"yn04lh"}],["path",{d:"m19 5-7 7",key:"194lzd"}]],aliases:["fork-knife-crossed"]};z.node;const K=x(z);export{H as C,T as R,K as U,Z as a,x as c,F as u};
