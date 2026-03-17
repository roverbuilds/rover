import React from 'react';

export interface RoverWheelProps extends React.SVGProps<SVGSVGElement> {}

export default function RoverWheel({ className = "", ...props }: RoverWheelProps) {
  return (
    <svg 
      viewBox="0 0 32 32" 
      xmlns="http://www.w3.org/2000/svg" 
      // Tailwind sınıflarını dışarıdan alabilmesi için className'i birleştiriyoruz
      className={`w-full h-full ${className}`} 
      role="status"
      aria-label="Loading..."
      {...props}
    >
      {/* Tekerleği merkezden (16px 16px) döndüren ana grup.
        Tailwind'in standart animate-spin'i çok hızlı (1s) olduğu için
        animationDuration ile onu ağır ve havalı bir dönüşe çeviriyoruz.
      */}
      <g 
        className="animate-spin" 
        style={{ transformOrigin: '16px 16px', animationDuration: '3s', animationTimingFunction: 'linear' }}
      >
        
        {/* 1. DIŞ DİŞLİLER (Kalın Kar/Uzay Lastiği Tırtıkları) */}
        {/* strokeDasharray değeri 32px tuvale kusursuz oturması için özel hesaplanmıştır */}
        <circle 
          cx="16" cy="16" r="14" 
          fill="none" 
          stroke="currentColor" 
          strokeWidth="3" 
          strokeDasharray="4 2.28" 
        />

        {/* 2. ANA JANT ÇERÇEVESİ (Tırtıkları içeriden tutan çember) */}
        <circle 
          cx="16" cy="16" r="11" 
          fill="none" 
          stroke="currentColor" 
          strokeWidth="1.5" 
        />

        {/* 3. İÇ JANT TELLERİ (6 Kollu Karakteristik Uzay Aracı Jantı) */}
        <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          {/* Dikey Tel */}
          <line x1="16" y1="5.5" x2="16" y2="26.5" />
          {/* Sağa Çapraz Tel */}
          <line x1="16" y1="5.5" x2="16" y2="26.5" transform="rotate(60 16 16)" />
          {/* Sola Çapraz Tel */}
          <line x1="16" y1="5.5" x2="16" y2="26.5" transform="rotate(120 16 16)" />
        </g>

        {/* 4. MERKEZ GÖBEK (Ortası boşluklu sağlam metalik donut) */}
        {/* Tellerin üstüne çizildiği için merkezde çok temiz bir birleşim noktası oluşturur */}
        <circle 
          cx="16" cy="16" r="3.5" 
          fill="none" 
          stroke="currentColor" 
          strokeWidth="2.5" 
        />

      </g>
    </svg>
  );
}