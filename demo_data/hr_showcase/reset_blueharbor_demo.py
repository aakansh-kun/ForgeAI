"""Developer-only script to safely remove ONLY the BlueHarbor HR demo data from SQLite and runs/.

Usage (from backend/ with .venv active):
    python ../demo_data/hr_showcase/reset_blueharbor_demo.py

Does NOT touch unrelated user factory runs, knowledge bases, or agents.
"""
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.core.config import get_settings
from app.db.models import Agent, FactoryRun, KnowledgeBase
from app.db.session import SessionLocal


def main() -> None:
    settings = get_settings()
    db = SessionLocal()
    try:
        kbs = db.query(KnowledgeBase).filter(KnowledgeBase.name == "BlueHarbor HR Policies").all()
        kb_ids = [kb.id for kb in kbs]

        runs = (
            db.query(FactoryRun)
            .filter(
                (FactoryRun.knowledge_base_id.in_(kb_ids))
                | (FactoryRun.brief.ilike("%BlueHarbor Marine Systems%"))
            )
            .all()
        )
        run_codes = [r.run_code for r in runs]
        for r in runs:
            db.delete(r)

        for kb in kbs:
            db.delete(kb)

        db.commit()

        # Remove runtime directories only for deleted BlueHarbor runs
        for code in run_codes:
            rdir = Path(settings.runs_dir) / code
            if rdir.exists():
                shutil.rmtree(rdir, ignore_errors=True)

        print(f"Reset complete: removed {len(runs)} BlueHarbor factory run(s) and {len(kbs)} knowledge base(s).")
    finally:
        db.close()


if __name__ == "__main__":
    main()
