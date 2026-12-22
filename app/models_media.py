from datetime import date, datetime
from sqlalchemy import Boolean, Column, Date, DateTime, Float, Integer, String, Text

from app.database import Base


class MediaItem(Base):
    __tablename__ = "media_items"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False, index=True)
    media_type = Column(String(40), default="serie", nullable=False, index=True)
    # serie, filme, anime, manga, hq, livro, album, musica, jogo, podcast, outro

    status = Column(String(30), default="quero", nullable=False, index=True)
    # quero, andamento, concluido, pausado, dropado, revisitar

    creator = Column(String(160), nullable=True)       # autor, artista, banda, diretor
    release_year = Column(Integer, nullable=True)
    genre = Column(String(120), nullable=True)         # gêneros separados por vírgula
    platform = Column(String(80), nullable=True)       # Netflix, Spotify, Kindle, Físico...

    progress_current = Column(Integer, default=0, nullable=False)
    progress_total = Column(Integer, nullable=True)
    progress_unit = Column(String(20), default="ep", nullable=False)  # ep, temp, cap, vol, pag, faixa, min, %

    rating = Column(Float, nullable=True)              # 0.0 a 10.0
    is_favorite = Column(Boolean, default=False, nullable=False)

    link = Column(String(500), nullable=True)
    cover_url = Column(String(500), nullable=True)

    started_date = Column(Date, nullable=True)
    finished_date = Column(Date, nullable=True)
    notes = Column(Text, nullable=True)                # onde parou, motivo do drop, comentário

    created_at = Column(DateTime, default=datetime.now, nullable=False)
    updated_at = Column(DateTime, default=datetime.now, nullable=False)
