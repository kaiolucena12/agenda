import type {Metadata,Viewport} from 'next';
import './globals.css';
export const metadata:Metadata={title:'Argus Planner',description:'Sua rotina, em ordem.',manifest:'/manifest.webmanifest',icons:{icon:'/icon-192.png',apple:'/icon-192.png'},appleWebApp:{capable:true,statusBarStyle:'default',title:'Argus'}};
export const viewport:Viewport={width:'device-width',initialScale:1,themeColor:'#142c36'};
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="pt-BR"><body>{children}</body></html>;
}
