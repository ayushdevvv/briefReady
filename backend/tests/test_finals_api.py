"""Offline HTTP journeys using the real FastAPI app and isolated database."""
import os
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from app.db import Base, get_db
from app.config import settings
from app.main import app

@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, 'groq_api_key', None)
    monkeypatch.setattr(settings, 'gemini_api_key', None)
    engine = create_engine(f'sqlite:///{tmp_path}/test.db', connect_args={'check_same_thread':False})
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    def db():
        with factory() as session: yield session
    app.dependency_overrides[get_db] = db
    with TestClient(app) as c: yield c
    app.dependency_overrides.clear()
    engine.dispose()

def project(c, text='We need a website with online payments and appointment booking. Customers should browse product pages.'):
    h={'X-Guest-ID':str(uuid4())}
    r=c.post('/api/projects',headers=h,json={'name':'Finals test','request_text':text})
    assert r.status_code==201
    return h, '/api/projects/'+r.json()['id']

def test_guest_empty_repeat_and_isolation(client):
    h,p=project(client,'                    ')
    assert client.post(p+'/analyse',headers=h).status_code==422
    assert client.get(p,headers={'X-Guest-ID':str(uuid4())}).status_code==404
    h,p=project(client)
    a=client.post(p+'/analyse',headers=h).json()
    b=client.post(p+'/analyse',headers=h).json()
    assert a['revision']==b['revision'] and a['requirements']==b['requirements']

def test_counterfactual_http_and_reset(client):
    h,p=project(client)
    a=client.post(p+'/analyse',headers=h).json()
    ids=[s['id'] for s in a['scenarios'][:3]]
    r=client.post(p+'/counterfactual/compare',headers=h,json={'scenario_ids':ids})
    assert r.status_code==200, r.text
    assert r.json()['run']['variant_count']==2**len(ids)
    assert r.json()['project']['requirements']==a['requirements']
    assert client.post(p+'/counterfactual/compare',headers=h,json={'scenario_ids':[ids[0],ids[0]]}).status_code==422
    b=client.post(p+'/reset',headers=h).json()
    assert not b['counterfactual_runs'] and not b['adaptive_suggestions']

def test_discovery_public_link_and_revocation(client):
    h,p=project(client)
    a=client.post(p+'/analyse',headers=h).json()
    r=client.post(p+'/discovery/sessions',headers=h,json={'client_label':'Reviewer'})
    assert r.status_code==200,r.text
    data=r.json(); path='/api'+data['share_path'].replace('/discover/','/discovery/')
    assert client.get(path).status_code==200
    assert client.post(path+'/answer',json={'answer':'     '}).status_code==422
    assert client.post(path+'/answer',json={'answer':'Maybe later'}).status_code==200
    assert client.post(path+'/answer',json={'answer':'Customers should pay online for consultation appointments.'}).status_code==200
    state=client.get(p,headers=h).json()
    assert state['responses'] and state['responses'][0]['status']=='pending_review'
    assert state['requirements']==a['requirements']
    assert client.post(p+'/discovery/sessions/'+data['session']['id']+'/revoke',headers=h).status_code==200
    assert client.get(path).status_code==404

def test_memory_approval_and_stale_proposal(client):
    h,p=project(client)
    a=client.post(p+'/analyse',headers=h).json()
    r=client.post(p+'/memory/compare',headers=h,json={'message':'Also add a multilingual customer loyalty rewards programme.'})
    assert r.status_code==200,r.text
    data=r.json(); assert data['project']['requirements']==a['requirements']
    r=client.post(p+'/memory/changes/'+data['proposal']['id']+'/review',headers=h,json={'approved':True})
    assert r.status_code==200,r.text
    assert r.json()['scope_baseline']['version']>a['scope_baseline']['version']

def test_source_replacement_requires_explicit_confirmation(client):
    h,p=project(client)
    a=client.post(p+'/analyse',headers=h).json()
    assert client.patch(p,headers=h,json={'request_text':'A completely different project request.'}).status_code==409
    assert client.get(p,headers=h).json()['requirements']==a['requirements']
    same=client.patch(p,headers=h,json={'request_text':a['request_text']}).json()
    assert same['revision']==a['revision']
    b=client.patch(p,headers=h,json={'request_text':'A completely different project request.','confirm_replace':True}).json()
    assert not b['analysed'] and not b['requirements']

def test_review_simulation_communication_brief_and_delete(client):
    h,p=project(client)
    a=client.post(p+'/analyse',headers=h).json()
    for scenario in a['scenarios']:
        sid=scenario['id']
        for path in ('a','b'):
            r=client.post(p+'/simulate',headers=h,json={'scenario_id':sid,'path':path})
            assert r.status_code==200,r.text
            assert r.json()['project']['requirements']==a['requirements']
        for status in ('false_positive','active'):
            assert client.post(p+'/scenarios/'+sid+'/review',headers=h,json={'status':status}).status_code==200
    r=client.post(p+'/communication/draft',headers=h,json={})
    assert r.status_code==200,r.text
    mid=r.json()['message']['id']
    assert client.patch(p+'/communication/'+mid,headers=h,json={'content':'Please confirm the payment workflow.'}).status_code==200
    assert client.post(p+'/communication/extract',headers=h,json={'message':'We need online payments for consultations.'}).status_code==200
    assert client.get(p+'/readiness',headers=h).status_code==200
    brief=client.get(p+'/brief',headers=h).json()['brief']
    brief['summary']='Reviewed project summary'
    assert client.patch(p+'/brief',headers=h,json={'brief':brief}).status_code==200
    assert client.post(p+'/versions',headers=h).status_code==200
    assert 'Reviewed project summary' in client.get(p+'/export.md',headers=h).json()['markdown']
    assert client.post(p+'/agent/run',headers=h,json={'task':'Review risks'}).status_code==503
    assert client.delete(p,headers=h).status_code==200
    assert client.get(p,headers=h).status_code==404
