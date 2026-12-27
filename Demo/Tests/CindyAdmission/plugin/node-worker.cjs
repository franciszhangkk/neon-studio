'use strict';
// Cindy requires an approved Node declaration for scheduler scripts. This
// on-demand entry has no operations and is never started by the plugin.
// It cannot relay model input or execute arbitrary commands.
const readline = require('node:readline');
readline.createInterface({input:process.stdin}).on('line',line=>{
  let request;
  try {request=JSON.parse(line);} catch {return;}
  if (!Object.hasOwn(request,'id')) return;
  process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:request.id,
    error:{code:-32601,message:'No worker methods in this test plugin'}})+'\n');
});
