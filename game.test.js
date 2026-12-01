import test from 'node:test';
import assert from 'node:assert/strict';
import {act,createGame,safeGame,BOARD} from '../game.js';

function room(){const g=createGame('ABCDE',{id:'p1',name:'Nova',color:'#4deeea'});act(g,'p2',{type:'join',name:'Orbit'});return g}
function withRandom(values,fn){const original=Math.random;let i=0;Math.random=()=>values[i++]??0;try{return fn()}finally{Math.random=original}}

test('new room hides session credentials from shared state',()=>{const g=createGame('ABCDE',{id:'p1',name:'Nova',sessionHash:'secret-hash'});const view=safeGame(g);assert.equal(view.players[0].sessionHash,undefined);assert.equal(view.password,undefined);assert.equal(view.players[0].id,'p1')});

test('host starts a room only after another player joins',()=>{const g=createGame('ABCDE',{id:'p1',name:'Nova'});assert.throws(()=>act(g,'p1',{type:'start'}),/at least one more player/);act(g,'p2',{type:'join',name:'Orbit'});act(g,'p1',{type:'start'});assert.equal(g.status,'playing');assert.equal(g.phase,'roll')});

test('server dice move a player and purchase updates shared assets',()=>{const g=room();act(g,'p1',{type:'start'});const result=withRandom([.2,.4],()=>act(g,'p1',{type:'roll'}));assert.deepEqual(result.dice,[2,3]);assert.equal(g.players[0].position,5);assert.equal(g.phase,'buy');act(g,'p1',{type:'buy'});assert.equal(g.players[0].cash,1300);assert.equal(g.properties[5].owner,'p1');assert.ok(g.players[0].properties.includes(5));assert.equal(g.phase,'await')});

test('rent transfers to the owner and uses railroad count',()=>{const g=room();act(g,'p1',{type:'start'});g.properties[5]={owner:'p1',houses:0,mortgaged:false};g.players[0].properties.push(5);withRandom([.2,.4],()=>act(g,'p1',{type:'roll'}));assert.equal(g.players[0].cash,1500);act(g,'p1',{type:'endTurn'});withRandom([.2,.4],()=>act(g,'p2',{type:'roll'}));assert.equal(g.phase,'await');assert.equal(g.players[0].cash,1525);assert.equal(g.players[1].cash,1475)});

test('debt pays available cash first and uses a mortgage to settle the balance',()=>{const g=room();act(g,'p1',{type:'start'});g.players[0].cash=30;g.properties[5]={owner:'p2',houses:0,mortgaged:false};g.properties[15]={owner:'p2',houses:0,mortgaged:false};g.properties[1]={owner:'p1',houses:0,mortgaged:false};g.players[0].properties.push(1);g.players[1].properties.push(5,15);withRandom([.2,.4],()=>act(g,'p1',{type:'roll'}));assert.equal(g.phase,'debt');assert.equal(g.players[0].cash,0);assert.equal(g.players[0].debt.amount,20);assert.equal(g.players[1].cash,1530);act(g,'p1',{type:'mortgage',space:1});assert.equal(g.phase,'await');assert.equal(g.players[0].cash,10);assert.equal(g.players[0].debt,null);assert.equal(g.players[1].cash,1550)});

test('auction resolves to the highest bid after the other player passes',()=>{const g=room();act(g,'p1',{type:'start'});g.phase='buy';g.players[0].position=1;act(g,'p1',{type:'decline'});act(g,'p1',{type:'bid',amount:80});act(g,'p2',{type:'passBid'});assert.equal(g.phase,'await');assert.equal(g.properties[1].owner,'p1');assert.equal(g.players[0].cash,1420)});

test('even-building rule prevents a second house on the same group before the first',()=>{const g=room();act(g,'p1',{type:'start'});g.properties[1]={owner:'p1',houses:0,mortgaged:false};g.properties[3]={owner:'p1',houses:0,mortgaged:false};g.players[0].properties.push(1,3);act(g,'p1',{type:'build',space:1});assert.throws(()=>act(g,'p1',{type:'build',space:1}),/Build evenly/);act(g,'p1',{type:'build',space:3});assert.equal(g.properties[1].houses,1);assert.equal(g.properties[3].houses,1);assert.equal(BOARD[1].house,50)});

test('hotels use the bank supply and can be sold back as four houses',()=>{const g=room();act(g,'p1',{type:'start'});g.properties[1]={owner:'p1',houses:0,mortgaged:false};g.properties[3]={owner:'p1',houses:0,mortgaged:false};g.players[0].properties.push(1,3);for(let n=0;n<4;n++){act(g,'p1',{type:'build',space:1});act(g,'p1',{type:'build',space:3})}act(g,'p1',{type:'build',space:1});assert.equal(g.properties[1].houses,5);assert.equal(g.bank.hotels,11);assert.equal(g.bank.houses,28);act(g,'p1',{type:'sellBuild',space:1});assert.equal(g.properties[1].houses,4);assert.equal(g.bank.hotels,12);assert.equal(g.bank.houses,24)});

test('Chance can move to a railroad and charge double rent',()=>{const g=room();act(g,'p1',{type:'start'});g.properties[15]={owner:'p2',houses:0,mortgaged:false};g.players[1].properties.push(15);const result=withRandom([2/6,3/6,4/16],()=>act(g,'p1',{type:'roll'}));assert.deepEqual(result.dice,[3,4]);assert.equal(g.players[0].position,15);assert.equal(g.players[1].cash,1550);assert.equal(g.players[0].cash,1450)});

test('going to jail ends the turn and failed jail rolls wait until the next turn',()=>{const g=room();act(g,'p1',{type:'start'});withRandom([2/6,3/6,9/16],()=>act(g,'p1',{type:'roll'}));assert.equal(g.players[0].position,10);assert.equal(g.players[0].jail,3);assert.equal(g.turn,1);assert.equal(g.phase,'roll');g.turn=0;g.phase='roll';withRandom([.2,.4],()=>act(g,'p1',{type:'roll'}));assert.equal(g.players[0].jail,2);assert.equal(g.turn,1);assert.equal(g.phase,'roll')});

test('three consecutive doubles send the player to jail and pass the turn',()=>{const g=room();act(g,'p1',{type:'start'});for(let i=0;i<3;i++)withRandom([.1,.1],()=>act(g,'p1',{type:'roll'}));assert.equal(g.players[0].jail,3);assert.equal(g.players[0].position,10);assert.equal(g.players[0].doubles,0);assert.equal(g.turn,1)});

test('trade atomically exchanges cash and owned properties',()=>{const g=room();act(g,'p1',{type:'start'});g.properties[1]={owner:'p1',houses:0,mortgaged:false};g.players[0].properties.push(1);g.properties[3]={owner:'p2',houses:0,mortgaged:false};g.players[1].properties.push(3);act(g,'p1',{type:'trade',to:'p2',cash:100,properties:[1],wantCash:50,wantProperties:[3]});act(g,'p2',{type:'acceptTrade'});assert.equal(g.players[0].cash,1450);assert.equal(g.players[1].cash,1550);assert.equal(g.properties[1].owner,'p2');assert.equal(g.properties[3].owner,'p1');assert.ok(!g.players[0].properties.includes(1));assert.ok(g.players[0].properties.includes(3))});

test('chat and trade offers work outside the active turn',()=>{const g=room();act(g,'p1',{type:'start'});act(g,'p2',{type:'chat',message:'Nice roll'});assert.match(g.log[0].text,/Nice roll/);act(g,'p2',{type:'trade',to:'p1',cash:50});act(g,'p1',{type:'acceptTrade'});assert.equal(g.players[0].cash,1550);assert.equal(g.players[1].cash,1450)});

test('leaving the lobby frees the seat and transfers host status',()=>{const g=room();act(g,'p1',{type:'leave'});assert.equal(g.players.length,1);assert.equal(g.players[0].id,'p2');act(g,'p3',{type:'join',name:'Comet'});act(g,'p2',{type:'start'});assert.equal(g.status,'playing')});

test('non-current player cannot roll and unaffiliated IDs cannot take actions',()=>{const g=room();act(g,'p1',{type:'start'});assert.throws(()=>act(g,'p2',{type:'roll'}),/not your turn/);assert.throws(()=>act(g,'intruder',{type:'chat',message:'hello'}),/not active/)});
