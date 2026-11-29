import { afterEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ user: {id:'verified-user',is_anonymous:false} as {id:string;is_anonymous:boolean}|null, verified:true, active:true, unavailable:false }));
vi.mock('next/headers', () => ({cookies:async () => ({getAll:()=>[],set:()=>{}})}));
vi.mock('@supabase/ssr', () => ({createServerClient:()=>({auth:{getUser:async()=>({data:{user:state.user},error:state.verified?null:{message:'invalid'}})},rpc:async()=>({data:state.active,error:state.unavailable?{message:'unavailable'}:null})})}));
import { currentUser } from '../../../src/server/auth';
afterEach(()=>{vi.unstubAllEnvs();state.user={id:'verified-user',is_anonymous:false};state.verified=true;state.active=true;state.unavailable=false;});
describe('verified active session boundary',()=>{
  function enable(){vi.stubEnv('PROCESSLENS_AUTH_ENABLED','1');vi.stubEnv('SUPABASE_URL','https://example.supabase.co');vi.stubEnv('SUPABASE_PUBLISHABLE_KEY','test-publishable');}
  it('accepts identity only when both Auth verification and active session succeed',async()=>{enable();expect((await currentUser())?.id).toBe('verified-user');});
  it('rejects a revoked session even when its access token still verifies',async()=>{enable();state.active=false;expect(await currentUser()).toBeNull();});
  it('fails closed when active-session lookup is unavailable',async()=>{enable();state.unavailable=true;expect(await currentUser()).toBeNull();});
  it('rejects unverifiable and anonymous identities',async()=>{enable();state.verified=false;expect(await currentUser()).toBeNull();state.verified=true;state.user={id:'anonymous',is_anonymous:true};expect(await currentUser()).toBeNull();});
});
