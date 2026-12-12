import express from "express";
import type {Request, Response} from "express";
import * as cheerio from "cheerio";
import {fileURLToPath} from "node:url";
import path from "node:path";

const app=express();

interface Coupon{
	code:string|undefined;
	price:string|undefined;
	description:string|undefined;
	expireDate:string|undefined;
	url?:string|undefined;
}

// Structural view of the domhandler nodes cheerio exposes; the scrapers
// walk prev/next/children directly, as they did before the TS migration.
interface DomNode{
	name?:string;
	type?:string;
	data?:string;
	attribs?:Record<string, string>;
	children:DomNode[];
	prev:DomNode;
	next:DomNode;
}

const asNode=(node:unknown):DomNode=>node as DomNode;
const rootChildren=(body:string, selector:string):DomNode[]=>asNode(cheerio.load(body)(selector)[0]).children;

// Use the built-in fetch (Node >= 18) instead of deprecated HTTP clients.
const rp=async (url:string):Promise<string>=>{
	const res=await fetch(url, {signal:AbortSignal.timeout(10000), headers:{"User-Agent":"Mozilla/5.0 (compatible; fastfoodCoupons/0.0.1)", ...(url.includes("ptt.cc")?{Cookie:"over18=1"}:{})}});
	if(!res.ok){
		throw new Error(`GET ${url} failed: ${res.status}`);
	}
	return res.text();
};
const url='https://www.ptt.cc/bbs/fastfood/M.1526277935.A.DA0.html';

app.use(express.json());
app.use(express.urlencoded({extended:false}));

app.get("/getKfcCoupons", async (_req:Request, res:Response)=>{
	let coupons=await rp("https://kfc.2dim.space")
	.then(body=>{
		let coupons:Coupon[]=[];
		cheerio.load(body)(".box").each((_i, el)=>{
			const e=asNode(el);
			let code:string|undefined, price:string|undefined, description:string|undefined, expireDate:string|undefined;
			e.children.forEach(e=>{
				if(e.name==="a"){
					e.children.forEach(e=>{
						if(e.name==="div"){
							price=e.children[0].data!;
						}
						else{
							code=e.children[0].data!;
						}
					});
				}
				else if(e.attribs&&e.attribs!.class==="vldt"){
					expireDate=e.children[0].children[e.children[0].children.length-1].data;
				}
				else if(e.type==="text"){
					description=e.data!;
				}
			});
			if(!(code!.includes("+"))){
				coupons.push({code, price, description, expireDate});
			}
		});
		return coupons;
	})
	.catch(error=>console.log("server.getKfcCoupons.rp", error));

	return res.json(coupons||[]);
});

app.get("/getPizzahutCoupons", async (_req:Request, res:Response)=>{
	let coupons=await rp("https://pizzahut.2dim.space/")
	.then(body=>{
		let coupons:Coupon[]=[];
		rootChildren(body, "#parent").forEach(e=>{
			if(e.attribs&&e.attribs!.class&&e.attribs!.class.includes("box")){
				let code:string|undefined, price:string|undefined, description:string|undefined, expireDate:string|undefined;
				e.children.forEach(e=>{
					if(e.name==="a"){
						e.children.forEach(e=>{
							if(e.name==="div"){
								price=e.children[0].data!;
							}
							else{
								code=e.data!;
							}
						});
					}
					else if(e.attribs&&e.attribs!.class==="vldt"){
						expireDate=e.children[0].children[e.children[0].children.length-1]&&e.children[0].children[e.children[0].children.length-1].data;
					}
					else if(e.type==="text"){
						description=e.data!;
					}
				});
				if(!(code!.includes("+"))){
					coupons.push({code, price, description, expireDate});
				}
			}
		});
		return coupons;
	})
	.catch(error=>console.log("server.getPizzahutCoupons.rp1", error));

	let i=0;
	let temp=await rp(url)
	.then(body=>{
		let coupons:Coupon[]=[];
		rootChildren(body, "#main-content").some(e=>{
			if(e.attribs&&e.attribs!.class==="f1 b7 hl"){
				i++;
			}
			if(i<3){
				return false;
			}
			if(i===4){
				return true;
			}
			if(e.type==="text"&&e.data!.trim()!==""){
				if(!(e.data!.includes("\n"))&&e.data!.includes("$")){
					//console.log(e.prev);return true;
					coupons.push({
						"code":e.prev.children[0].data!.trim(),
						"price":e.data!.trim(),
						"description":e.next.children[0].data!.trim(),
						"expireDate":e.next.next.data!.split("\n")[0]!.trim(),
					});
				}
				else if(e.data!.includes("$")){
					const tParts=e.data!.split("\n");
					const t=tParts[tParts.length-1]!.split("$");
					coupons.push({
						"code":t[0]!.trim(),
						"price":"$"+t[1]!.trim(),
						"description":e.next.children[0].data!.trim(),
						"expireDate":e.next.next.data!.split("\n")[0]!.trim(),
					});
				}
				else if(e.data!.includes("限悠遊卡付款")){
					coupons.push({
						"code":e.data!.trim(),
						"price":"$ ?",
						"description":e.next.children[0].data!.trim(),
						"expireDate":e.next.next.data!.split("\n")[0]!.trim(),
					});
				}
			}
			return false;
		});
		//console.log(coupons);
		return coupons;
	})
	.catch(error=>console.log("server.getPizzahutCoupons.rp2", error));

	coupons=(coupons||[]).concat(temp||[]);

	//let result=[{"code":"18205", "price":99, "description":"指定口味個人比薩/黃金起司餃1份+薯星星*10+330ml飲", "expireDate":"?"}];
	return res.json(coupons||[]);
});

app.get("/getDominosCoupons", async (_req:Request, res:Response)=>{
	let i=0;
	let coupons=await rp(url)
	.then(body=>{
		let coupons:Coupon[]=[];
		rootChildren(body, "#main-content").some(e=>{
			if(e.attribs&&e.attribs!.class==="f1 b7 hl"){
				i++;
			}
			if(i<4){
				return false;
			}
			if(i===5){
				return true;
			}
			if(e.type==="text"&&e.data!.trim().includes("~")){////總有些空白element，要想其他判斷方式
				if(e.prev.prev.prev.attribs!.class==="f3 hl"){//悠遊卡
					coupons.push({
						"code":e.prev.prev.prev.children[0].data,
						"price":"$ ?",
						"description":e.prev.children[0].data,
						"expireDate":e.data!.split("\n")[0].trim(),
					});
				}
				else if(e.prev.name==="a"){
					coupons.push({
						"code":e.prev.prev.prev.prev.prev.children&&e.prev.prev.prev.prev.prev.children[0].data,
						"price":e.prev.prev.prev.prev.data!.trim(),
						"description":e.prev.prev.prev.children[0].data,
						"expireDate":e.data!.split("\n")[0].trim(),
						"url":e.prev.attribs!.href,
					});
				}
			}
			return false;
		});
		//console.log(coupons);
		return coupons;
	})
	.catch(error=>console.log("server.getDominosCoupons.rp", error));

	//let result=[{"code":"18205", "price":99, "description":"指定口味個人比薩/黃金起司餃1份+薯星星*10+330ml飲", "expireDate":"?"}];
	return res.json(coupons||[]);
});

app.get("/getNapoliCoupons", async (_req:Request, res:Response)=>{
	let i=0;
	let coupons=await rp(url)
	.then(body=>{
		let coupons:Coupon[]=[];
		rootChildren(body, "#main-content").some(e=>{
			if(e.attribs&&e.attribs!.class==="f1 b7 hl"){
				i++;
			}
			if(i<5){
				return false;
			}
			if(i===6){
				return true;
			}
			if(e.type==="text"&&e.data!.trim()!==""){
				if(e.data!.includes("$")){
					coupons.push({
						"code":"?",
						"price":e.data!.trim(),
						"description":e.next.children[0].data!.trim(),
						"expireDate":e.next.next.data!.split("\n")[0]!.trim(),
					});
				}
			}
			return false;
		});
		//console.log(coupons);
		return coupons;
	})
	.catch(error=>console.log("server.getNapoliCoupons.rp", error));

	//let result=[{"code":"18205", "price":99, "description":"指定口味個人比薩/黃金起司餃1份+薯星星*10+330ml飲", "expireDate":"?"}];
	return res.json(coupons||[]);
});

app.get("/getImg", async (_req:Request, res:Response)=>{
	let img:({imgPizzahut:Record<string,string>}|undefined)=await rp(url)
	.then(body=>{
		let flagPizzahut=false;
		let imgPizzahut:Record<string, string>={};
		rootChildren(body, "#main-content").forEach(e=>{
			if(e.children&&e.children[0].data&&e.children[0].data!.includes("imgur")){//pivot=圖片網址
				if(e.prev.prev.name==="span"&&e.prev.prev.children[0].data!.trim()==="必勝客 優惠代碼"){
					flagPizzahut=true;//開始抓必勝客圖片
				}
				if(e.prev.prev.name==="span"&&e.prev.prev.children[0].data!.trim()==="MOS"){
					flagPizzahut=false;//停止抓必勝客圖片
				}
				let url=e.children[0].data!.trim();//刪除前後空白換行
				if(!url.includes("i.imgur")){
					url=url.replace("imgur", "i.imgur");//img一致化
				}
				if(!url.includes(".jpg")&&!url.includes(".png")){
					url+=".jpg";//加了才是直接顯示圖片的網址
				}
				if(flagPizzahut&&e.prev.data!.trim()!==""){
					imgPizzahut[e.prev.data!.trim()]=url.replace("http:", "https:");
				}
			}
		});
		return {imgPizzahut};
	})
	.catch(error=>{console.log("server.getImg.rp1", error); return undefined;});

	const imgResult:{imgPizzahut?:Record<string,string>; imgKfc?:Record<string,string>}=img||{};
	imgResult.imgKfc=await rp("https://kfc.2dim.space/img.html")
	.then(body=>{
		let imgKfc:Record<string, string>={};
		rootChildren(body, "#images").forEach(e=>{
			if(e.name==="img"){
				let url=e.attribs!.lnk.trim();//刪除前後空白換行
				if(!url.includes("i.imgur")){
					url=url.replace("imgur", "i.imgur");//img一致化
				}
				if(!url.includes(".jpg")&&!url.includes(".png")){
					url+=".jpg";//加了才是直接顯示圖片的網址
				}
				let code=e.attribs!.id.trim().replace("i", "");
				if(code==="abc"){
					code="ABC自由選";
				}
				imgKfc[code]=url.replace("http:", "https:");//統一https
			}
		});
		return imgKfc;
	})
	.catch(error=>{console.log("server.getImg.rp2", error); return undefined;});

	var temp=await rp("https://pizzahut.2dim.space/img.html")
	.then(body=>{
		let imgPizzahut:Record<string, string>={};
		rootChildren(body, "#images").forEach(e=>{
			if(e.name==="img"){
				let url=e.attribs!.lnk.trim();//刪除前後空白換行
				if(!url.includes("i.imgur")){
					url=url.replace("imgur", "i.imgur");//img一致化
				}
				if(!url.includes(".jpg")&&!url.includes(".png")){
					url+=".jpg";//加了才是直接顯示圖片的網址
				}
				imgPizzahut[e.attribs!.id.trim().replace("i", "")]=url.replace("http:", "https:");//統一https
			}
		});
		return imgPizzahut;
	})
	.catch(error=>{console.log("server.getImg.rp2", error); return undefined;});
	imgResult.imgPizzahut=Object.assign({}, imgResult.imgPizzahut, temp||{});

	return res.json(imgResult);
});

//Serve static assets if in production
if (process.env.NODE_ENV==='production'){
	//Set static folder
	app.use(express.static('client/build'));

	app.get('*', (_req:Request, res:Response)=>res.sendFile('index.html', {root:path.join(path.dirname(fileURLToPath(import.meta.url)), 'client/build')}));
}

const port=process.env.PORT||5000;

app.listen(port, ()=>console.log(`LISTENING ON PORT ${port}`));
