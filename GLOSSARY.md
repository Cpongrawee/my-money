# My Money (กระเป๋าของฉัน)

A personal money tracker for one person, built from Thai bank-transfer and payment slips.

## Language

### Capturing money movements

**Slip** (สลิป):
An image of a payment or transfer receipt produced by a Slip Source app.
_Avoid_: Receipt, screenshot, image

**Slip Source**:
The banking or wallet app that produced a Slip, such as K PLUS or เป๋าตัง (Pao Tang). Every Slip has exactly one.
_Avoid_: Bank, file type, format

**Transaction** (รายการ):
One recorded movement of money, created from a Slip or entered by hand.
_Avoid_: Item, record, entry

**Reference** (เลขอ้างอิง):
The identifier a Slip Source gives a transfer. Two Slips with the same Reference and amount are the same Transaction.
_Avoid_: Transaction ID, ref no.

**Needs Review** (ตรวจสอบ):
The state of a Transaction whose captured details are not yet trusted and must be confirmed by the owner.
_Avoid_: Unverified, flagged, error

### Classifying money

**Transaction Type**:
Whether a Transaction is an Expense, an Income, or an Own-Account Transfer.

**Expense** (รายจ่าย):
Money leaving the owner to someone else.

**Income** (รายรับ):
Money arriving to the owner from someone else.

**Own-Account Transfer** (โอนบัญชีตัวเอง):
Money moving between two accounts or wallets the owner holds. It is neither Income nor Expense.
_Avoid_: Transfer (on its own), internal transfer

**Payee** (ผู้รับ / ร้านค้า):
The person or shop on the other side of a Transaction.
_Avoid_: Merchant, recipient, counterparty

**Category** (หมวดหมู่):
A label the owner uses to group Transactions of one Transaction Type.

**Learned Category** (หมวดที่แอปจำ):
A remembered pairing of a Payee and Transaction Type with a Category, taught by the owner and applied to future Transactions only.
_Avoid_: Rule, auto-category

### Planning

**Budget** (งบ):
A spending limit for one Category in one calendar month, counting Expenses only.
_Avoid_: Limit, cap
