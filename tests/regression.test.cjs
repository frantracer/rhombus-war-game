const {test}=require('node:test');
const assert=require('node:assert/strict');
const html=require('node:fs').readFileSync(require.resolve('../index.html'),'utf8');
const [engine,ui]=Array.from(html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g),m=>m[1]);
new Function(ui);
// Run the inline rules and save loader without mounting the SVG board.
const game=new Function('localStorage',engine+ `
const ME=0,draw=()=>{};
`+ui.slice(ui.indexOf('const fresh='),ui.indexOf('const slow='))+
ui.slice(ui.indexOf('const KEY='),ui.indexOf('// Trim the outer margin'))+
'} return {newGame,canBuildAt,resolve,emptyPlan,boot,state,nextPlan}')({getItem:()=>null});

test('both castles reject construction, ordinary tiles allow it',()=>{
  const s=game.newGame();
  for(const n of [0,24,1]){
    s.u[1].n=n;
    s.u=s.u.filter(u=>u.p===0);
    const p=game.emptyPlan();
    p.ord[2]={build:'bar'};
    assert.equal(game.canBuildAt(s,n),n===1);
    assert.equal(game.resolve(s,[p,game.emptyPlan()]).ev.built.length,n===1?1:0);
  }
});

test('farms require wheat and mines require rock at planning and resolution',()=>{
  const s=game.newGame();
  s.u[1].n=1;
  for(const site of [null,'farm','mine']){
    s.sites[1]=site;
    for(const build of ['farm','mine']){
      const plan=game.emptyPlan();
      plan.ord[2]={build};
      assert.equal(game.canBuildAt(s,1,build),site===build);
      assert.equal(game.resolve(s,[plan,game.emptyPlan()]).ev.built.length,site===build?1:0);
    }
  }
});

test('crossing casualties match the report for large stacks on both sides',()=>{
  for(const p of [0,1]){
    const s=game.newGame(),plans=[game.emptyPlan(),game.emptyPlan()];
    s.u=[{id:1,p:1-p,t:'soldier',n:1}];
    plans[1-p].ord[1]={to:0};
    for(let id=2;id<=101;id++){
      s.u.push({id,p,t:'builder',n:0});
      plans[p].ord[id]={to:1};
    }
    s.next=102;
    const {S,ev}=game.resolve(s,plans);
    assert.equal(ev.cross[0].loss[p],100);
    assert.deepEqual(S.u.map(u=>u.id),[1]);
  }
});

test('invalid boards are ignored and legacy saves retain valid orders',()=>{
  const original=game.state().S;
  for(const bad of [{hp:null},{u:[null]},{b:[]},{nexusRally:{builder:99}},{next:1}]){
    game.boot({S:{...game.newGame(),...bad}});
    assert.equal(game.state().S,original);
  }
  const S=game.newGame();
  delete S.sites;
  game.boot({S,plan:{ord:{1:{to:2},2:{build:'farm'}},tr:[3],nx:{k:'soldier',c:99}},
    log:[null,{t:1,m:'<span class="e m">nexus</span>'},{t:2,m:'<img>'}]});
  const saved=game.state();
  assert.equal(saved.S.sites.length,25);
  assert.deepEqual(saved.plan,{ord:{1:{to:2}},tr:[],nx:{k:'soldier',c:1}});
  assert.deepEqual(saved.log,[{t:1,m:'<span class="e m">castle</span>'}]);
});

test('barracks repeat together within the combined castle and barracks budget',()=>{
  const S=game.newGame();
  for(const n of [1,2])S.b[n]={p:0,t:'bar'};
  S.f[0]=9;
  S.s[0]=3;
  game.boot({S,lastNexus:{k:'soldier',c:1}});
  const board=game.state().S;
  assert.deepEqual(game.nextPlan([1,2]).tr,[1,2]);
  assert.deepEqual(game.nextPlan([2]).tr,[2]);
  assert.deepEqual(game.nextPlan([]).tr,[]);
  board.f[0]=8;
  assert.deepEqual(game.nextPlan([1,2]).tr,[]);
  board.f[0]=9;
  board.s[0]=2;
  assert.deepEqual(game.nextPlan([1,2]).tr,[]);
  board.b[1]=null;
  assert.deepEqual(game.nextPlan([1,2]).tr,[2]);
});
