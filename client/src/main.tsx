import React from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { PlayerProvider } from './context/PlayerContext.tsx'
import { SearchProvider } from './context/SearchContext.tsx'
import { CartProvider } from './context/CartContext.tsx'
import { BrowserRouter } from 'react-router-dom'
import { WaveformCacheProvider } from './context/WaveformContext.tsx'
import { CoverCacheProvider } from './context/CoverCache.tsx'
import { PlaybackBlobCacheProvider } from './context/PlaybackBlobCache.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <ErrorBoundary scope="app">
            <BrowserRouter>
                <WaveformCacheProvider>
                    <CoverCacheProvider>
                        <PlaybackBlobCacheProvider>
                            <CartProvider>
                                <PlayerProvider>
                                    <SearchProvider>
                                        <App />
                                    </SearchProvider>
                                </PlayerProvider>
                            </CartProvider>
                        </PlaybackBlobCacheProvider>
                    </CoverCacheProvider>
                </WaveformCacheProvider>
            </BrowserRouter>
        </ErrorBoundary>
    </React.StrictMode>
)
