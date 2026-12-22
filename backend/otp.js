import {randomInt} from 'node:crypto'
import {audit,check,digest,issueSession,throttle,token} from './security.js'

export async function sendCode({ticket,code}){
 const sent=await fetch('https://aurexbiotech.in/api/hrm-mail',{
   method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',
   signal:AbortSignal.timeout(35000),body:JSON.stringify({ticket,code})
 })
 if(!sent.ok)throw Error('Mail unavailable')
}

export async function challenge(db,user,deliver){
 await throttle(db,[['otp-send:'+user.id,5]],30000)
 const nonce=token(),ticket=token(),code=String(randomInt(100000,1000000))
 await db.write(async sql=>{
  const [current]=await sql('SELECT * FROM hrm_users WHERE id=? AND is_active=1',[user.id])
  check(current?.role_name==='Director' && current.password_hash===user.password_hash,403,'Please sign in again.')
  const [pending]=await sql('SELECT email FROM hrm_pending_email WHERE user_id=?',[user.id])
  const email=pending?user.destination:current.email
  check(email===user.destination&&(!pending||pending.email===digest(email)),409,'Account updated. Sign in again.')
  await sql('DELETE FROM hrm_codes WHERE user_id=? OR expires<=?',[user.id,Date.now()])
  await sql('INSERT INTO hrm_codes (user_id,challenge,proof,ticket,email,credential,expires,tries) VALUES (?,?,?,?,?,?,?,0)',
    [user.id,digest(nonce),digest(nonce+code),digest(ticket+code),email,digest(current.password_hash),Date.now()+300000])
 })
 try{await deliver({ticket,code})}catch{
  await db.write(sql=>sql('DELETE FROM hrm_codes WHERE challenge=?',[digest(nonce)]))
  check(false,503,'Email delivery failed. Please try again later.')
 }
 return {challenge:nonce}
}

export function verification(app,db,cookie){
 app.post('/api/otp/delivery',async(req,res)=>{
  const {ticket,code}=req.body
  check(typeof ticket==='string'&&ticket.length===43&&typeof code==='string'&&/^\d{6}$/.test(code),400,'Invalid delivery.')
  const email=await db.write(async sql=>{
    const [entry]=await sql('SELECT * FROM hrm_codes WHERE ticket=? AND expires>?',[digest(ticket+code),Date.now()])
    check(entry,403,'Invalid delivery.')
    await sql('UPDATE hrm_codes SET ticket=NULL WHERE user_id=?',[entry.user_id])
    return entry.email
  })
  res.json({email})
 })
 app.post('/api/otp/verify',async(req,res)=>{
  const {challenge:nonce,code}=req.body
  const error='Incorrect or expired code. Try again or request a new code.'
  check(typeof nonce==='string'&&nonce.length===43&&typeof code==='string'&&/^\d{6}$/.test(code),400,error)
  await throttle(db,[['otp-verify:'+req.ip,60]],30000)
  const device=req.body.trust===true?token():null
  const session=await db.write(async sql=>{
    const [c]=await sql('SELECT * FROM hrm_codes WHERE challenge=? AND expires>? AND tries<5',[digest(nonce),Date.now()])
    if(!c)return null
    if(c.proof!==digest(nonce+code)){
      await sql('UPDATE hrm_codes SET tries=tries+1 WHERE user_id=?',[c.user_id])
      return null
    }
    const [user]=await sql('SELECT * FROM hrm_users WHERE id=? AND is_active=1',[c.user_id])
    const [pending]=await sql('SELECT email FROM hrm_pending_email WHERE user_id=?',[c.user_id])
    check(user?.role_name==='Director'&&user.password_hash&&digest(user.password_hash)===c.credential&&(pending?pending.email===digest(c.email):user.email===c.email),403,error)
    if(pending){
      await sql('UPDATE hrm_users SET email=? WHERE id=?',[c.email,user.id])
      await sql('DELETE FROM hrm_pending_email WHERE user_id=?',[user.id])
      await sql('DELETE FROM hrm_sessions WHERE user_id=?',[user.id])
      await audit(sql,user.display_name,'Verified new Director email',c.email)
    }
    await sql('DELETE FROM hrm_codes WHERE user_id=?',[user.id])
    await sql('DELETE FROM hrm_limits WHERE bucket=?',[digest('login:'+c.email)])
    await sql('DELETE FROM hrm_trusted WHERE expires<=?',[Date.now()])
    if(device)await sql('INSERT INTO hrm_trusted (device,user_id,credential,expires) VALUES (?,?,?,?)',[digest(device),user.id,c.credential,Date.now()+2592000000])
    await audit(sql,user.display_name,'Signed in with email OTP',c.email)
    return issueSession(sql,req,user.id)
  })
  check(session,403,error)
  if(device)res.cookie('__Host-hrm-trusted',device,{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:2592000000})
  cookie.set(res,session)
  res.json({ok:true})
 })
}
