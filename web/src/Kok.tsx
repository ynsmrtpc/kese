import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'

// Parola girildikten sonra yüklenen parça: yönlendirici ve bütün sayfalar.
export default function Kok() {
  return <BrowserRouter><App /></BrowserRouter>
}
