import { Route, Routes } from "react-router-dom";
import Landing from "./pages/Landing";
import { About, Contact } from "./pages/StaticPages";
import { Register } from "./pages/AuthPages";

export default function App() {
  return <Routes>
    <Route path="/" element={<Landing />} />
    <Route path="/about" element={<About />} />
    <Route path="/contact" element={<Contact />} />
    <Route path="/register" element={<Register />} />
    <Route path="*" element={<main className="public-page"><h1>Página no encontrada</h1></main>} />
  </Routes>;
}
