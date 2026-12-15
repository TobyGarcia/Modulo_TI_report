const {startLab}=require('../backend/test/helpers/ticket-lab');
async function main(){
  if(!process.env.QR_TEST_DATABASE_URL)throw new Error('Configura QR_TEST_DATABASE_URL: sistema_qr_test en loopback.');
  const lab=await startLab(process.env.QR_TEST_DATABASE_URL);
  console.log(JSON.stringify({url:lab.base,portal:`${lab.base}/aplicacion`,admin:'admin_prueba',tecnico:'tecnico',password:'Local-Tickets-2026!',schema:lab.schema,mode:'Directorio simulado local; datos ficticios'},null,2));
  process.stdin.setEncoding('utf8');
  process.stdin.on('data',async data=>{if(data.trim()==='restart'){await lab.stop();await lab.start();console.log('Backend local reiniciado; datos ficticios conservados.');}});
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>lab.cleanup().finally(()=>process.exit()));
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
