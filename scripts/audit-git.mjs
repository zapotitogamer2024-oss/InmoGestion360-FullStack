import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const executable='C:/Program Files/Git/cmd/git.exe';
const git=(args,{binary=false,input,allowFailure=false}={})=>{
  const result=spawnSync(executable,args,{cwd:root,encoding:binary?undefined:'utf8',input,maxBuffer:128*1024*1024,windowsHide:true});
  if(result.error||result.status!==0&&!allowFailure)throw new Error(`No se pudo completar la inspección Git (${args[0]}).`);
  return binary?result.stdout:(result.stdout||'');
};
// Secret values remain only in process memory. Findings never contain matching text.
const secrets=[];
const envPath=resolve(root,'.env');
if(existsSync(envPath))for(const line of readFileSync(envPath,'utf8').split(/\r?\n/)){
  const match=line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
  if(match&&/PASSWORD|SECRET|TOKEN|PRIVATE_KEY|API_KEY/.test(match[1])){
    const value=match[2].replace(/^(['"])(.*)\1$/,'$2');if(value.length>=4)secrets.push(value);
  }
}
for(const file of ['backend/.jwt-secret','.jwt-secret'])if(existsSync(resolve(root,file))){const value=readFileSync(resolve(root,file),'utf8').trim();if(value.length>=4)secrets.push(value);}
const credentialsPath=resolve(root,'backend/.demo-credentials.json');
if(existsSync(credentialsPath)){
  const stored=JSON.parse(readFileSync(credentialsPath,'utf8'));
  for(const user of stored.users||[])if(typeof user.password==='string'&&user.password.length>=4)secrets.push(user.password);
}
const redact=value=>secrets.reduce((result,secret)=>result.split(secret).join('[REDACTADO]'),String(value));
const patterns=[
  ['private_key',/-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['github_token',/\b(?:gh[pousr]_[A-Za-z0-9]{32,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['aws_access_key',/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['jwt_token',/\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{20,}\b/],
  ['bcrypt_hash',/\$2[abxy]\$\d{2}\$[./A-Za-z0-9]{53}/],
  ['credential_url',/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|https?):\/\/[^\s/:'"<>]+:[^\s/@'"<>]+@/i],
];
const scan=(content,location)=>{
  const hits=[];
  if(secrets.some(secret=>content.includes(Buffer.from(secret))))hits.push({location:redact(location),rule:'coincidencia_secreto_local',match:'[REDACTADO]'});
  const string=content.toString('utf8');
  for(const [rule,pattern] of patterns)if(pattern.test(string))hits.push({location:redact(location),rule,match:'[REDACTADO]'});
  return hits;
};
const tracked=git(['ls-files','--cached','-z']).split('\0').filter(Boolean);
const staged=git(['diff','--cached','--name-only','-z']).split('\0').filter(Boolean);
const working=git(['ls-files','--cached','--others','--exclude-standard','-z']).split('\0').filter(Boolean);
const refs=git(['for-each-ref','--format=%(refname)']).trim().split(/\r?\n/).filter(Boolean).map(redact);
const reachableCommits=git(['rev-list','--all']).trim().split(/\r?\n/).filter(Boolean);
const reflogCommits=git(['reflog','show','--all','--format=%H'],{allowFailure:true}).trim().split(/\r?\n/).filter(Boolean);
const objectLines=git(['cat-file','--batch-all-objects','--batch-check=%(objectname) %(objecttype) %(objectsize)']).trim().split(/\r?\n/).filter(Boolean);
const objects=objectLines.map(line=>{const [oid,type,size]=line.split(' ');return{oid,type,size:Number(size)};});
const paths=new Map(git(['rev-list','--objects','--all']).trim().split(/\r?\n/).filter(Boolean).map(line=>{const [oid,...path]=line.split(' ');return[oid,path.join(' ')];}));
const findings=[];
let scannedWorkingFiles=0;
for(const file of working){const path=resolve(root,file);if(existsSync(path)&&statSync(path).isFile()){findings.push(...scan(readFileSync(path),`working:${file}`));scannedWorkingFiles++;}}
const artifactInspections=[];
const artifactRequire=createRequire(resolve(root,'backend/package.json'));
for(const file of working.filter(path=>/\.(?:png|xlsx)$/i.test(path))){
  const bytes=readFileSync(resolve(root,file));
  if(file.toLowerCase().endsWith('.png')){
    const chunkTypes=[];let metadataChunks=0;
    for(let offset=8;offset+12<=bytes.length;){
      const length=bytes.readUInt32BE(offset),type=bytes.subarray(offset+4,offset+8).toString('ascii');
      if(offset+12+length>bytes.length)throw new Error('La imagen PNG tiene una estructura inválida.');
      chunkTypes.push(type);
      if(['tEXt','iTXt','zTXt','eXIf'].includes(type)){
        metadataChunks++;
        let content=bytes.subarray(offset+8,offset+8+length);
        if(type==='zTXt'){const separator=content.indexOf(0);if(separator>=0)content=inflateSync(content.subarray(separator+2));}
        findings.push(...scan(content,`png-metadata:${file}:${type}`));
      }
      offset+=length+12;
    }
    artifactInspections.push({path:file,format:'PNG',chunk_types:[...new Set(chunkTypes)],metadata_chunks:metadataChunks,metadata_scanned:true});
  }else{
    const archive=await artifactRequire('unzipper').Open.buffer(bytes);
    let entriesScanned=0;
    for(const entry of archive.files.filter(entry=>entry.type==='File')){
      if(entry.uncompressedSize>20*1024*1024)throw new Error('Se necesita revisión adicional de un archivo comprimido demasiado grande.');
      findings.push(...scan(await entry.buffer(),`xlsx-entry:${file}:${entry.path}`));entriesScanned++;
    }
    artifactInspections.push({path:file,format:'XLSX',entries_scanned:entriesScanned,contents_decompressed:true});
  }
}
let scannedGitObjects=0;
for(const object of objects.filter(object=>['blob','commit','tag'].includes(object.type))){findings.push(...scan(git(['cat-file',object.type,object.oid],{binary:true}),`git:${paths.get(object.oid)||object.type+':'+object.oid}`));scannedGitObjects++;}
const sensitiveFilename=/(^|\/)(?:\.env(?:\..+)?|\.jwt-secret.*|\.demo-credentials.*\.json)$/;
const ignoredExamples=[
  '.env','backend/.env','frontend/.env.local','backend/.demo-credentials.json','.demo-credentials-copy.json','backend/.jwt-secret','.jwt-secret',
  'backend/node_modules/test/file.js','frontend/node_modules/test/file.js','backend/dist/main.js','frontend/dist/app.js',
  '.local/newman-report.json','.local/env-export.json','.local/storage-state.json','backend/.local/token.json',
  'newman/report.json','newman-report.json','playwright-report/index.html','test-results/example.txt','blob-report/result.zip','playwright/.auth/admin.json','.auth/state.json',
  'capture.har','temporary.tmp','temporary.temp','backup.bak','editor.swp','backend/uploads/example.jpg',
];
const ignoreChecks=ignoredExamples.map(path=>({path,ignored:git(['check-ignore','--no-index',path],{allowFailure:true}).trim().length>0}));
const sensitiveTracked=tracked.filter(file=>sensitiveFilename.test(file)&&!file.endsWith('.env.example')).map(redact);
const suspiciousIncludedNames=working.filter(file=>!file.endsWith('.env.example')&&/(?:^|\/)(?:\.env(?:\..+)?|.*(?:credentials|jwt-secret|storage[-_.]?state|auth[-_.]?state|environment[-_.]?export|env[-_.]?export).*\.(?:json|txt|env|log|ya?ml))$/i.test(file)).map(redact);
const exampleTrackedSafe=git(['check-ignore','--no-index','.env.example'],{allowFailure:true}).trim().length===0;
const remotes=git(['remote']).trim().split(/\r?\n/).filter(Boolean).map(name=>{
  const raw=git(['remote','get-url',name],{allowFailure:true}).trim();let transport='local',host=null,embeddedCredentials=false;
  try{const url=new URL(raw);transport=url.protocol.replace(':','');host=url.hostname;embeddedCredentials=Boolean(url.username||url.password);}catch{if(/^[^\s@]+@[^:]+:/.test(raw)){transport='ssh';host=raw.split('@')[1].split(':')[0];}}
  return{name:redact(name),transport,host:redact(host||''),embedded_credentials:embeddedCredentials};
});
const report={
  executed_at:new Date().toISOString(),mode:'read-only-local-no-network',
  git:{initialized:existsSync(resolve(root,'.git')),tracked_files:tracked.length,staged_files:staged.length,reachable_commits:reachableCommits.length,reflog_entries:reflogCommits.length,refs,objects:objects.length,object_types:Object.fromEntries(['blob','tree','commit','tag'].map(type=>[type,objects.filter(object=>object.type===type).length])),remotes},
  scan:{working_files:scannedWorkingFiles,git_objects:scannedGitObjects,includes_unreachable_objects:true,known_local_secret_values_loaded:true,values_persisted:false,patterns:patterns.map(([name])=>name),findings,sensitive_tracked_files:sensitiveTracked,suspicious_included_names:suspiciousIncludedNames},
  artifact_inspections:artifactInspections,
  ignore_checks:ignoreChecks,env_example_allowed:exampleTrackedSafe,
  success:findings.length===0&&sensitiveTracked.length===0&&suspiciousIncludedNames.length===0&&ignoreChecks.every(check=>check.ignored)&&exampleTrackedSafe&&!remotes.some(remote=>remote.embedded_credentials),
  limitations:['La auditoría identifica coincidencias con secretos locales y patrones de tokens de alta confianza; no demuestra ausencia absoluta de otros secretos desconocidos.','Los objetos Git se leen localmente; no se contactan remotos ni se publica, prepara, confirma, reescribe o elimina contenido.'],
};
writeFileSync(resolve(root,'docs/git-audit.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({report:'docs/git-audit.json',success:report.success,git:report.git,scan:{working_files:scannedWorkingFiles,git_objects:scannedGitObjects,findings:findings.map(finding=>({location:finding.location,rule:finding.rule})),sensitive_tracked_files:sensitiveTracked,suspicious_included_names:suspiciousIncludedNames},artifacts_checked:artifactInspections.length,ignore_checks_passed:ignoreChecks.filter(check=>check.ignored).length,ignore_checks_total:ignoreChecks.length,env_example_allowed:exampleTrackedSafe},null,2));
if(!report.success)process.exitCode=1;
