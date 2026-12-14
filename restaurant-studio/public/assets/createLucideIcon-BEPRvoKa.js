import{r}from"./client-yCjYLn3U.js";const H={veg:"photo-1601050690597-df0568f70950",indian:"photo-1585937421612-70a008356fbe",chinese:"photo-1585032226651-759b368d7246",bistro:"photo-1512621776951-a57141f2eefd",italian:"photo-1513104890138-7c749659a591",finedining:"photo-1414235077428-338989a2e8c0",cafe:"photo-1509042239860-f550ce710b93",burger:"photo-1568901346375-23c9450c58cd",other:"photo-1504674900247-0877df9cc836"},_="photo-1517248135467-4c7edcad34c4",q=(e,t)=>`https://images.unsplash.com/${e}?w=${t||400}&q=70&auto=format&fit=crop`;/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const L=e=>e==null?void 0:e.replace(/([a-z0-9])([A-Z])/g,"$1-$2").toLowerCase();/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function E(e,t,n=[]){if(t==null)throw new Error("[lucide]: iconNode is required when icon name is used");return{name:L(e),size:24,node:t,...n.length>0?{aliases:n}:{}}}/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const I=e=>{let t="",n=!1;for(const o of e){if(o==="-"||o==="_"||o<=" "){n=t.length>0;continue}t.length===0?t+=o.toLowerCase():t+=n?o.toUpperCase():o,n=!1}return t};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const P=e=>{const t=I(e);return t.charAt(0).toUpperCase()+t.slice(1)};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const m=(...e)=>{const t=new Set;for(const n of e)if(typeof n=="string")for(const o of n.split(/\s+/))o&&t.add(o);return[...t].join(" ")};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const c={xmlns:"http://www.w3.org/2000/svg",width:24,height:24,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":2,"stroke-linecap":"round","stroke-linejoin":"round"};/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function S(e){return e!=null}function $(e,t={}){var k,w;const n=t.attributeNames??{},o=s=>n[s]??s,l=e.size??e.width??c.width,u=e.size??e.height??c.height,d=((k=e.aliases)==null?void 0:k.filter(s=>typeof s=="string"&&s.trim()!=="").map(s=>`lucide-${s}`))??[],f=[...e.name?[`lucide-${e.name}`]:[],...d],i=((w=t.className)==null?void 0:w.split(" ").filter(Boolean))??[],b=t.includeDefaultClasses===!1?m(...i):m("lucide",...f,...i),N=t.absoluteStrokeWidth?Number(t.strokeWidth??c["stroke-width"])*Number(e.size??e.width??c.width)/Number(t.size??t.width??c.width):t.strokeWidth??c["stroke-width"];return["svg",{...Object.entries(c).reduce((s,[a,h])=>(s[o(a)]=h,s),{}),..."color"in t&&t.color&&{[o("stroke")]:t.color},..."size"in t&&S(t.size)&&{[o("width")]:t.size,[o("height")]:t.size},..."width"in t&&S(t.width)&&{[o("width")]:t.width},..."height"in t&&S(t.height)&&{[o("height")]:t.height},[o("stroke-width")]:N,...b&&{[o("class")]:b},[o("viewBox")]:`0 0 ${l} ${u}`,...t.hasA11yProp===!1?{[o("aria-hidden")]:"true"}:{},..."attributes"in t&&t.attributes},e.node.map(s=>{const[a,h,g]=s,C=t.nonScalingStroke?{[o("vector-effect")]:"non-scaling-stroke",...h}:h;return g?[a,C,g]:[a,C]})]}/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function j(e,t={}){return $(e,{...t,attributeNames:{...t.attributeNames,class:"className","stroke-width":"strokeWidth","stroke-linecap":"strokeLinecap","stroke-linejoin":"strokeLinejoin","vector-effect":"vectorEffect"}})}/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const B=e=>{if(e==null||typeof e!="object")return!1;for(const t in e)if(Object.prototype.hasOwnProperty.call(e,t)&&(t.startsWith("aria-")||t==="role"||t==="title")&&e[t]!=null)return!0;return!1},R=r.createContext({}),O=()=>r.useContext(R),T=r.forwardRef(({color:e,size:t,width:n,height:o,strokeWidth:l,absoluteStrokeWidth:u,nonScalingStroke:d,className:f="",children:i,iconNode:b=[],icon:N={node:b,aliases:[],size:24},...x},k)=>{const{size:w=24,strokeWidth:s=2,absoluteStrokeWidth:a=!1,nonScalingStroke:h=!1,color:g="currentColor",className:C=""}=O()??{},p=!!i||B(x),[A,W,y=[]]=j(N,{color:e??g,width:n??t??w,height:o??t??w,strokeWidth:l??s,absoluteStrokeWidth:u??a,nonScalingStroke:d??h,className:m(C,f),hasA11yProp:p,attributes:x});return r.createElement(A,{ref:k,...W},[...y.map(([z,v])=>r.createElement(z,v)),...Array.isArray(i)?i:[i]])});/**
 * @license lucide-react v1.75.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */function D(e,t=[],n=[]){const o=typeof e=="string"?E(e,t,n):e,l=r.forwardRef(({className:u,...d},f)=>r.createElement(T,{ref:f,icon:o,className:u,...d}));return o.name&&(l.displayName=P(o.name)),l}export{H as C,_ as R,D as c,q as u};
