import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Api, Feedback, Row, label, nameOf, currency } from './api';
import { Field } from './config';

@Component({selector:'form-dialog',standalone:true,imports:[CommonModule,ReactiveFormsModule,MatDialogModule,MatFormFieldModule,MatInputModule,MatSelectModule,MatButtonModule,MatCheckboxModule,MatDatepickerModule,MatProgressSpinnerModule],template:`
  <div class="dialog-heading"><span class="eyebrow">INMOGESTIÓN 360</span><h2 mat-dialog-title>{{data.title}}</h2><p>Completa los datos para continuar. Los campos con * son obligatorios.</p></div>
  <mat-dialog-content><form [formGroup]="form" class="form-grid" (ngSubmit)="save()">
    @for(field of data.fields;track field.key){
      @if(visible(field)){
      @if(field.type==='boolean'){<mat-checkbox [formControlName]="field.key">{{field.label}}</mat-checkbox>}
      @else{<mat-form-field appearance="outline" [class.wide]="field.type==='textarea'"><mat-label>{{field.label}}</mat-label>
        @if(field.type==='select'){<mat-select [formControlName]="field.key">@if(!field.required){<mat-option [value]="null">Sin asignar</mat-option>}@for(opt of options(field);track opt.value){<mat-option [value]="opt.value">{{opt.text}}</mat-option>}</mat-select>}
        @else if(field.type==='textarea'){<textarea matInput [formControlName]="field.key" rows="3"></textarea>}
        @else if(field.type==='date'){<input matInput [matDatepicker]="picker" [formControlName]="field.key" (click)="picker.open()" placeholder="dd/mm/aaaa"><mat-datepicker #picker></mat-datepicker>}
        @else{<input matInput [type]="inputType(field)" [formControlName]="field.key" [min]="field.min ?? null" [max]="field.max ?? null" [step]="field.type==='money'?'0.01':'1'" [autocomplete]="field.type==='password'?'new-password':'off'">}
        @if(form.get(field.key)?.invalid){<mat-error>{{validationText(field)}}</mat-error>}
      </mat-form-field>}
      }
    }
    @if(error()){<div class="inline-error wide" role="alert">{{error()}}</div>}
    <button type="submit" hidden></button>
  </form></mat-dialog-content>
  <mat-dialog-actions align="end"><button mat-button (click)="ref.close()" [disabled]="saving()">Cancelar</button><button mat-flat-button (click)="save()" [disabled]="saving()">@if(saving()){<mat-spinner diameter="18"></mat-spinner>}{{saving()?'Guardando…':data.submit||'Guardar cambios'}}</button></mat-dialog-actions>
`})
export class FormDialog {
  data=inject<{title:string;fields:Field[];resource:string;row?:Row;initial?:Row;action?:string;submit?:string}>(MAT_DIALOG_DATA);ref=inject(MatDialogRef<FormDialog>);api=inject(Api);feedback=inject(Feedback);
  form=new FormGroup<Record<string,FormControl>>({}); lookups=signal<Record<string,Row[]>>({});saving=signal(false);error=signal('');label=label;
  constructor(){
    for(const field of this.data.fields){let value=this.data.row?.[field.key]??this.data.initial?.[field.key]??(field.type==='boolean'?true:field.type==='select'&&field.options?field.options[0]:field.type==='number'&&field.key==='dia_vencimiento'?5:''); if(field.type==='date'&&value&&!(value instanceof Date))value=new Date(String(value).slice(0,10)+'T12:00:00'); if(field.relation&&value)value=Number(value);const rules=[];if(field.required&&!(field.type==='password'&&this.data.row))rules.push(Validators.required); if(field.min!=null)rules.push(Validators.min(field.min));if(field.max!=null)rules.push(Validators.max(field.max)); if(field.type==='email')rules.push(Validators.email);if(field.type==='password')rules.push(Validators.minLength(10)); this.form.addControl(field.key,new FormControl(value,rules));}
    for(const relation of new Set(this.data.fields.map(f=>f.relation).filter(Boolean) as string[])){this.api.list(relation,{limit:100}).subscribe({next:r=>this.lookups.update(current=>({...current,[relation]:r.data})),error:e=>this.feedback.error(e)});}
    this.form.get('modalidad')?.valueChanges.subscribe(()=>this.propertyRules());this.form.get('tipo')?.valueChanges.subscribe(()=>this.propertyRules());this.propertyRules();
    this.form.get('rol')?.valueChanges.subscribe(()=>this.tenantRule());this.tenantRule();
    this.form.get('inmueble_id')?.valueChanges.subscribe((id)=>{if(this.data.resource==='contratos'&&!this.data.row){const property=this.lookups()['inmuebles']?.find(p=>p['id']===id);if(property)this.form.patchValue({propietario_id:property['propietario_id'],oficina_id:property['oficina_id'],canon_mensual:Number(property['precio_alquiler']||0)});}});
  }
  propertyRules(){
    if(this.data.resource!=='inmuebles')return;
    const mode=this.form.get('modalidad')?.value,type=this.form.get('tipo')?.value;
    for(const field of this.data.fields){const c=this.form.get(field.key);if(!c)continue;const visible=this.visible(field);if(!visible)c.disable({emitEvent:false});else c.enable({emitEvent:false});}
    for(const key of ['precio_venta','precio_alquiler']){const required=mode==='AMBAS'||mode===(key==='precio_venta'?'VENTA':'ALQUILER');const control=this.form.get(key);control?.setValidators(required?[Validators.required,Validators.min(0.01)]:[Validators.min(0.01)]);control?.updateValueAndValidity({emitEvent:false});}
    for(const key of ['habitaciones','banos','cocinas','parcela','urbanizacion','numero_accesos','acondicionamiento']){const c=this.form.get(key);const required=['habitaciones','banos','cocinas'].includes(key)&&['CASA','DEPARTAMENTO','VILLA'].includes(type)||['parcela','urbanizacion'].includes(key)&&type==='VILLA'||['numero_accesos','acondicionamiento'].includes(key)&&['LOCAL_COMERCIAL','OFICINA'].includes(type);const numeric=['habitaciones','banos','cocinas','parcela','numero_accesos'].includes(key);c?.setValidators(required?[Validators.required,...(numeric?[Validators.min(1)]:[])]:numeric?[Validators.min(0)]:[]);c?.updateValueAndValidity({emitEvent:false});}
  }
  tenantRule(){const c=this.form.get('arrendatario_id');if(this.data.resource==='usuarios'&&c){c.setValidators(this.form.get('rol')?.value==='ARRENDATARIO'?[Validators.required]:[]);c.updateValueAndValidity({emitEvent:false});}}
  visible(field:Field){const type=this.form.get('tipo')?.value;if(this.data.resource==='inmuebles'){if(['habitaciones','cocinas','urbanizacion'].includes(field.key)&&['OFICINA','LOCAL_COMERCIAL'].includes(type))return false;if(['numero_accesos','acondicionamiento'].includes(field.key)&&!['OFICINA','LOCAL_COMERCIAL'].includes(type))return false;if(field.key==='parcela'&&!['CASA','VILLA'].includes(type))return false;} return true;}
  options(field:Field){return field.relation?(this.lookups()[field.relation]||[]).map(row=>({value:row['id'],text:field.relation==='obligaciones'?`${row['contrato_codigo']||'#'+row['contrato_id']} · ${String(row['periodo']).slice(0,7)} · saldo ${currency(row['saldo'])}`:nameOf(row)})):(field.options||[]).map(value=>({value,text:label(value)}));}
  inputType(field:Field){return field.type==='money'||field.type==='number'?'number':field.type||'text';}
  validationText(field:Field){const errors=this.form.get(field.key)?.errors;if(errors?.['required'])return 'Este campo es obligatorio';if(errors?.['email'])return 'Introduce un correo válido';if(errors?.['minlength'])return 'Utiliza al menos 10 caracteres';return `Introduce un valor válido${field.min!=null?' (mínimo '+field.min+')':''}`;}
  save(){this.form.markAllAsTouched();if(this.form.invalid||this.saving())return;const body:Row={};for(const field of this.data.fields){if(!this.visible(field))continue;let v=this.form.get(field.key)?.value;if(v===''||v===null||v===undefined){if(this.data.row&&field.type!=='password')body[field.key]=['text','textarea','email','time'].includes(field.type||'text')?'':null;continue;}if(field.type==='date'&&v instanceof Date){v=`${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}`;}if(field.type==='number'||field.type==='money')v=Number(v);body[field.key]=v;}
    if(body['fecha_inicio']&&body['fecha_fin']&&body['fecha_inicio']>body['fecha_fin']){this.error.set('La fecha de finalización debe ser posterior al inicio.');return;}
    this.saving.set(true);this.error.set('');const path=this.data.action||`${this.data.resource}${this.data.row?'/'+this.data.row['id']:''}`;const request=this.data.row&&!this.data.action?this.api.patch(path,body):this.api.post(path,body);request.subscribe({next:result=>{this.api.changed();this.feedback.ok('Datos guardados correctamente');this.ref.close(result);},error:e=>{this.saving.set(false);const m=e?.error?.message;this.error.set(Array.isArray(m)?m.join(' · '):m||'No se pudo guardar. Revisa los datos e inténtalo de nuevo.');}});
  }
}
@Component({standalone:true,imports:[MatDialogModule,MatButtonModule],template:`<h2 mat-dialog-title>{{data.title||'Confirmar operación'}}</h2><mat-dialog-content><p>{{data.message}}</p></mat-dialog-content><mat-dialog-actions align="end"><button mat-button [mat-dialog-close]="false">Volver</button><button mat-flat-button [mat-dialog-close]="true">{{data.confirm||'Confirmar'}}</button></mat-dialog-actions>`})
export class ConfirmDialog {data=inject(MAT_DIALOG_DATA);}
@Component({standalone:true,imports:[CommonModule,MatDialogModule,MatButtonModule],template:`<h2 mat-dialog-title>{{data.title}}</h2><mat-dialog-content><div class="record-detail">@for(item of data.items;track item.label){<div><span>{{item.label}}</span><strong>{{item.value}}</strong></div>}</div>@if(data.history){<h3>Historial relacionado</h3><div class="mini-history">@for(row of data.history;track $index){<p>{{row}}</p>}@empty{<p class="muted">No hay movimientos relacionados.</p>}</div>}</mat-dialog-content><mat-dialog-actions align="end"><button mat-flat-button mat-dialog-close>Cerrar</button></mat-dialog-actions>`})
export class DetailDialog {data=inject(MAT_DIALOG_DATA);}
