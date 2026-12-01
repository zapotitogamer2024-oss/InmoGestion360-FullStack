import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn, HttpParams } from '@angular/common/http';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, throwError } from 'rxjs';

export type Row = Record<string, any>;
export interface Page<T = Row> { data: T[]; total: number; page: number; limit: number; }
export interface User { id: number; nombre: string; email: string; rol: 'ADMINISTRADOR'|'AGENTE'|'ARRENDATARIO'; arrendatario_id?: number; }
export interface Dashboard { indicators: Record<string, number>; charts: Record<string, {label:string; value:number}[]>; proximos_contratos: Row[]; actividad: Row[]; }
export const API_URL = 'http://localhost:3000/api';
@Injectable({providedIn:'root'})
export class Api {
  private http = inject(HttpClient);
  readonly changes = signal(0);
  get<T = any>(path: string, query: Row = {}) { let params = new HttpParams(); for (const [key,value] of Object.entries(query)) if(value !== '' && value !== null && value !== undefined) params=params.set(key,String(value)); return this.http.get<T>(`${API_URL}/${path}`,{params}); }
  list(resource:string, query:Row = {}) {return this.get<Page>(resource,query);}
  post<T = any>(path:string, value:any) {return this.http.post<T>(`${API_URL}/${path}`,value);}
  patch<T = any>(path:string, value:any) {return this.http.patch<T>(`${API_URL}/${path}`,value);}
  delete(path:string) {return this.http.delete(`${API_URL}/${path}`);}
  excel(query:Row) {let params = new HttpParams(); for(const [k,v] of Object.entries(query)) if(v!==''&&v!=null) params=params.set(k,String(v)); return this.http.get(`${API_URL}/reportes/excel`,{params,responseType:'blob'});}
  changed(){ this.changes.update(v=>v+1); }
  image(url:string) { return !url?'/property-placeholder.svg':url.startsWith('/')?`http://localhost:3000${url}`:url; }
}
@Injectable({providedIn:'root'})
export class Auth {
  user=signal<User|null>(null);
  private api=inject(Api); private router=inject(Router);
  token(){return sessionStorage.getItem('inmo_token');}
  login(email:string,password:string){return this.api.post<{access_token:string;user:User}>('auth/login',{email,password});}
  accept(data:{access_token:string;user:User}){sessionStorage.setItem('inmo_token',data.access_token);this.user.set(data.user);}
  load(){return this.api.get<User>('auth/me');}
  logout(){sessionStorage.removeItem('inmo_token');this.user.set(null);this.router.navigateByUrl('/login');}
  admin(){return this.user()?.rol==='ADMINISTRADOR';}
  tenant(){return this.user()?.rol==='ARRENDATARIO';}
}
export const authInterceptor:HttpInterceptorFn=(req,next)=>{
  const auth=inject(Auth); const router=inject(Router);
  const token=auth.token();
  return next(token&&req.url.startsWith(API_URL)?req.clone({setHeaders:{Authorization:`Bearer ${token}`}}):req).pipe(catchError((error:HttpErrorResponse)=>{if(error.status===401&&!req.url.endsWith('/auth/login')){sessionStorage.removeItem('inmo_token');auth.user.set(null);router.navigateByUrl('/login');} return throwError(()=>error);}));
};
@Injectable({providedIn:'root'})
export class Feedback {
  private snack=inject(MatSnackBar);
  ok(message:string){this.snack.open(message,'Cerrar',{duration:4000,panelClass:'success-toast'});}
  error(e:any){const messages=e?.error?.message; this.snack.open(Array.isArray(messages)?messages.join(' · '):messages||'No se pudo completar la operación. Comprueba la conexión con la API.','Cerrar',{duration:8000,panelClass:'error-toast'});}
}
export function label(value:any):string { if(value==null||value==='') return '—'; return String(value).replaceAll('_',' ').toLowerCase().replace(/^./,c=>c.toUpperCase()); }
export function nameOf(row:Row):string {return row['titulo']||row['codigo']||row['referencia']||row['nombre']||[row['nombres'],row['apellidos']].filter(Boolean).join(' ')||`#${row['id']}`;}
export function currency(value:any){return new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(Number(value||0));}
