'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {reserve}=require('../editorial-multisource147');
const now=Date.parse('2026-12-31T19:00:00Z');
const lead={title:'Veldio testspeler tekent',publishedAt:new Date(now).toISOString()};
const url='https://www.sc-heerenveen.nl/nieuws/veldio-testspeler-';
const pick=(urls,leads,t=now)=>reserve(urls,new Set(),leads,[],[],t,u=>new URL(u).hostname);
test('Late feeds and canonical links get one research slot per article',()=>{
 const tips=[...Array(210).fill({...lead,title:'ander onderwerp'}),lead];
 assert.deepEqual(pick([url+'a',url+'a?ref=b','https://invalid.example/veldio-testspeler'],tips),[url+'a']);
 assert.deepEqual(pick([url+'a'],[lead],now+49*36e5),[]);
});
test('Equally ranked research rotates within the publisher cap',()=>{
 const urls=Array.from({length:6},(_,i)=>url+i);
 const first=pick(urls,[lead]);
 assert.equal(first.length,3);
 assert.deepEqual(first,pick(urls,[lead]));
 assert.equal(new Set([...first,...pick(urls,[lead],now+900000)]).size,4);
});
