import { bootstrapApplication } from '@angular/platform-browser';
import { LOCALE_ID } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeEsEc from '@angular/common/locales/es-EC';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideNativeDateAdapter, MAT_DATE_LOCALE } from '@angular/material/core';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { App, Shell, LoginPage, authGuard } from './app/app';
import { authInterceptor } from './app/api';
import { DashboardPage } from './app/dashboard';
import { CatalogPage, PropertyDetailPage } from './app/catalog';
import { ResourcePage } from './app/resources';
import { ReportsPage } from './app/reports';

const intl=new MatPaginatorIntl();intl.itemsPerPageLabel='Filas por página:';intl.nextPageLabel='Página siguiente';intl.previousPageLabel='Página anterior';intl.firstPageLabel='Primera página';intl.lastPageLabel='Última página';intl.getRangeLabel=(page,size,length)=>`${length?1+page*size:0} – ${Math.min((page+1)*size,length)} de ${length}`;
const admin=['ADMINISTRADOR'];const team=['ADMINISTRADOR','AGENTE'];
registerLocaleData(localeEsEc);
bootstrapApplication(App,{providers:[provideHttpClient(withInterceptors([authInterceptor])),provideNativeDateAdapter(),{provide:LOCALE_ID,useValue:'es-EC'},{provide:MAT_DATE_LOCALE,useValue:'es-EC'},{provide:MatPaginatorIntl,useValue:intl},provideRouter([
 {path:'login',component:LoginPage},
 {path:'',component:Shell,canActivate:[authGuard],children:[
  {path:'',redirectTo:'dashboard',pathMatch:'full'},
  {path:'dashboard',component:DashboardPage,canActivate:[authGuard],data:{roles:admin}},
  {path:'inmuebles',component:CatalogPage,canActivate:[authGuard],data:{roles:team}},
  {path:'inmuebles/:id',component:PropertyDetailPage,canActivate:[authGuard],data:{roles:team}},
  ...['propietarios','oficinas','clientes','visitas','arrendatarios','contratos','obligaciones','pagos','garantias','usuarios'].map(resource=>({path:resource,component:ResourcePage,canActivate:[authGuard],data:{resource,roles:['usuarios','garantias'].includes(resource)?admin:['obligaciones','pagos'].includes(resource)?['ADMINISTRADOR','ARRENDATARIO']:resource==='contratos'?undefined:team}})),
  {path:'reportes',component:ReportsPage,canActivate:[authGuard],data:{roles:admin}}
 ]},
 {path:'**',redirectTo:'dashboard'}
])]}).catch(error=>console.error(error));
