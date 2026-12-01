"""The media token and public server address must describe the same room."""
import jwt
from fastapi.testclient import TestClient
from app.main import app
from app.config import settings


def test_rtc_connection_details_and_role_permissions():
    with TestClient(app) as client:
        created = client.post('/api/sessions', json={
            'instructor_name': 'Media check', 'instructor_email': 'media@example.org',
            'course_name': 'Media regression test',
        }).json()
        sid = created['session_id']
        student = client.post(f'/api/sessions/{sid}/join', json={
            'consent_version': 'v1', 'display_name': 'Private camera',
        }).json()
        for identity, instructor, credential in [
            (f'instructor-{sid}', True, created['instructor_token']),
            (student['student_id'], False, student['device_token']),
        ]:
            response = client.post(f'/api/sessions/{sid}/rtc-token',
                                   params={'identity': identity, 'instructor': instructor},
                                   headers={'Authorization': f'Bearer {credential}'})
            assert response.status_code == 200
            data = response.json()
            assert data['url'] == settings.LIVEKIT_URL
            claims = jwt.decode(data['token'], settings.LIVEKIT_API_SECRET,
                                algorithms=['HS256'], options={'verify_aud': False})
            assert claims['video']['room'] == sid
            assert claims['video']['canPublish'] is instructor
            assert claims['video']['canSubscribe'] is True
            assert claims['sub'] == identity
        assert client.post(f'/api/sessions/{sid}/rtc-token',
                           params={'identity': student['student_id'], 'instructor': True},
                           headers={'Authorization': f'Bearer {student["device_token"]}'}).status_code == 403
