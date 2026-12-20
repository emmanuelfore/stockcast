export type Product={id:number;name:string;sku:string;category:string;color?:string;sizes:string[];price_cents:number;stock:number;image:string|null;featured:boolean;enabled:boolean;priority:number;is_new:boolean;restocked_at?:string};
export type Settings={storeName:string;currency:string;threshold:number;maxAgeSeconds:number;template:string;mode:string;connected:boolean;inventoryAt:string};
export type Manifest={settings:Settings;fresh:boolean;products:Product[];eligibleCount:number};
export type Dashboard={settings:Settings;stats:{total:number;inStock:number;outOfStock:number;lowStock:number;withImages:number;eligible:number;featured:number};recent:{id:number;at:string;type:string;detail?:string}[]};
export type ProductPage={items:Product[];total:number;page:number;pages:number};
export type SqlSource={id:number;name:string;host:string;instance?:string;port?:number;database:string;integratedSecurity:boolean;username?:string;encrypt:boolean;trustServerCertificate:boolean;timeoutSeconds:number;enabled:boolean;lastSuccessAt?:string};
export type DbObject={schema:string;name:string;type:string;columns:{name:string;dataType:string;nullable:boolean}[]};
export async function api<T>(path:string,method='GET',body?:unknown):Promise<T>{
  const response=await fetch('/api'+path,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined});
  if(!response.ok){let error='Request failed';try{const result=await response.json();error=result.error||result.title||error}catch{}throw new Error(error)}
  return response.json() as Promise<T>;
}
export const money=(cents:number,currency:string)=>new Intl.NumberFormat(undefined,{style:'currency',currency}).format(cents/100);
