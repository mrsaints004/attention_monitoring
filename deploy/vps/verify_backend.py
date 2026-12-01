"""Verify deployed HTTPS/WSS and media credentials without printing credentials."""
import asyncio,json,csv,io,sys
import httpx
import websockets

BASE='https://gboyega-api.159-54-140-214.sslip.io'
ORIGIN='https://attention-monitoring.vercel.app'

async def main():
    async with httpx.AsyncClient(base_url=BASE,timeout=20,headers={'Origin':ORIGIN}) as client:
        response=await client.get('/api/ready');response.raise_for_status()
        assert response.json()['status']=='ready'
        assert response.headers['access-control-allow-origin']==ORIGIN
        preflight=await client.options('/api/sessions',headers={'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,authorization'})
        assert preflight.status_code==200
        denied=await client.options('/api/sessions',headers={'Origin':'https://untrusted.example','Access-Control-Request-Method':'POST'})
        assert denied.status_code==400
        response=await client.post('/api/sessions',json={'instructor_name':'Deployment verification','instructor_email':'deployment-check@example.invalid','course_name':'Deployment verification (test session)'})
        response.raise_for_status();created=response.json();sid=created['session_id'];headers={'Authorization':'Bearer '+created['instructor_token']}
        student=None
        try:
            response=await client.post(f'/api/sessions/{sid}/join',json={'display_name':'Deployment test alias','consent_version':'v1'})
            response.raise_for_status();student=response.json()
            for identity,instructor,token in [('deployment-test-instructor',True,created['instructor_token']),(student['student_id'],False,student['device_token'])]:
                response=await client.post(f'/api/sessions/{sid}/rtc-token',params={'identity':identity,'instructor':str(instructor).lower()},headers={'Authorization':'Bearer '+token})
                response.raise_for_status();assert response.json()['token'].count('.')==2
                assert response.json()['url'].startswith('wss://'), 'RTC endpoint must return the secure media address'
            endpoint=BASE.replace('https://','wss://')
            async with websockets.connect(f'{endpoint}/ws/student/{sid}/{student["student_id"]}',origin=ORIGIN,subprotocols=['attention',student['device_token']]) as socket:
                await socket.send(json.dumps({'s_eye':1,'s_gaze':1,'s_yawn':1,'s_affect':.8,'attention_index':95,'quality_flag':'normal','inference_mode':'four_cue','boredom':.15,'confusion':.25}))
                await socket.send(json.dumps({'invalid':True}))
                assert json.loads(await asyncio.wait_for(socket.recv(),10))['type']=='error'
                async with websockets.connect(f'{endpoint}/ws/instructor/{sid}',origin=ORIGIN,subprotocols=['attention',created['instructor_token']]) as dashboard:
                    data=json.loads(await asyncio.wait_for(dashboard.recv(),10))
                    assert data['students'][0]['boredom']==.15 and data['students'][0]['confusion']==.25
                response=await client.get(f'/api/sessions/{sid}/export',headers=headers);response.raise_for_status()
                row=next(csv.DictReader(io.StringIO(response.text)));assert row['boredom']=='0.15' and row['confusion']=='0.25'
            print('PASS: HTTPS readiness, allowed/rejected CORS, session/join, instructor/student RTC tokens, WSS telemetry/dashboard and CSV.')
        finally:
            if student:
                response=await client.post(f'/api/sessions/{sid}/students/{student["student_id"]}/withdraw',headers={'Authorization':'Bearer '+student['device_token']});response.raise_for_status()
            response=await client.post(f'/api/sessions/{sid}/end',headers=headers);response.raise_for_status()
    from livekit import api
    from app.config import settings
    service=api.LiveKitAPI(url=settings.LIVEKIT_URL,api_key=settings.LIVEKIT_API_KEY,api_secret=settings.LIVEKIT_API_SECRET)
    try:
        await service.room.list_rooms(api.ListRoomsRequest())
        print('PASS: LiveKit Cloud accepted the configured API credentials.')
    finally:await service.aclose()

if __name__=='__main__':asyncio.run(main())
