"""Demo users, sample documents and customer rows."""
import shutil
from pathlib import Path
import pandas as pd
import pymupdf
from docx import Document as Docx
from sqlalchemy import select
from . import rag
from .auth import hash_password
from .config import settings
from .db import Customer, Document, Session, User


def make_samples(d: Path):
    d.mkdir(parents=True, exist_ok=True)
    rows = []
    products = [("Nimbus Laptop", "Computers", 62000, 41), ("Orbit Phone", "Mobiles", 28000, 120), ("Pulse Earbuds", "Audio", 3500, 310), ("Vertex Monitor", "Computers", 14500, 66), ("Echo Speaker", "Audio", 5200, 95)]
    for i, region in enumerate(["South", "North", "West"]):
        for name, cat, price, units in products:
            u = units + i * 7
            rows.append({"product": name, "category": cat, "region": region, "units": u, "revenue": u * price})
    pd.DataFrame(rows).to_excel(d / "monthly_sales.xlsx", index=False)
    pd.DataFrame(rows).iloc[:10].to_csv(d / "regional_sample.csv", index=False)
    pdf = pymupdf.open()
    for text in ["Acme Leave Policy\n\nFull-time employees receive 18 days of paid annual leave per year.\nSick leave is 12 days per year. A medical certificate is required for more than 3 consecutive days.\nLeave requests must be submitted 7 days in advance.",
                 "Acme Remote Work Policy\n\nEmployees may work from home 2 days per week with manager approval.\nA VPN connection is mandatory when accessing company systems remotely."]:
        pdf.new_page().insert_textbox((50, 50, 545, 780), text, fontsize=12)
    pdf.save(d / "hr_policy.pdf")
    doc = Docx()
    for p in ["Acme Refund and Support Policy", "Customers can request a full refund within 30 days of purchase with the original invoice.", "Hardware products carry a 12 month warranty covering manufacturing defects.", "Support tickets are answered within 24 hours on business days."]:
        doc.add_paragraph(p)
    doc.save(d / "refund_policy.docx")
    (d / "salary_bands.txt").write_text("Confidential compensation bands for managers.\nSoftware engineer band L2 salary range is 9 to 14 lakh rupees per year.\nAnnual increment budget is 8 percent.")


def bootstrap_admin():
    with Session.begin() as s:
        if s.scalar(select(User).limit(1)):
            return
        if len(settings.admin_password) < 10:
            raise RuntimeError("Set ADMIN_PASSWORD (10+ characters) to create the first admin account")
        s.add(User(username=settings.admin_username, role="admin", password_hash=hash_password(settings.admin_password)))


def seed():
    with Session.begin() as s:
        if s.scalar(select(User).limit(1)):
            return
        for name in ["admin", "manager", "employee"]:
            s.add(User(username=name, role=name, password_hash=hash_password(name + "123")))
        s.add_all([Customer(name="Madurai Textiles", email="ops@maduraitextiles.example", status="active", region="South"),
                   Customer(name="Delhi Retail Co", email="buy@delhiretail.example", status="pending", region="North"),
                   Customer(name="Pune Systems", email="it@punesystems.example", status="active", region="West")])
    samples = Path(settings.upload_dir).parent / "samples"
    make_samples(samples)
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    with Session() as s:
        admin = s.scalar(select(User).where(User.username == "admin"))
    for f in sorted(samples.iterdir()):
        dest = Path(settings.upload_dir) / f.name
        shutil.copy(f, dest)
        with Session.begin() as s:
            doc = Document(owner_id=admin.id, filename=f.name, path=str(dest), visibility="managers" if "salary" in f.name else "company")
            s.add(doc); s.flush()
            doc.chunks = rag.index_document(doc)
