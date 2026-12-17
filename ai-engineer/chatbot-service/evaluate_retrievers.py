"""Compare TF-IDF character n-gram settings on the held-out FAQ test split."""

import chatbot_core as cb


def main():
    data = cb.load_data()
    cb.set_slang(data["slang"])

    train = data["var"].loc[data["var"].split == "train"]
    test = data["var"].loc[data["var"].split == "test"]
    if train.empty or test.empty:
        raise SystemExit("Dataset harus memiliki variasi dengan split train dan test.")

    train_pairs = list(zip(train.question, train.faq_id))
    queries = test.question.tolist()
    gold = test.faq_id.tolist()
    augmentations = cb.augment_all(data["kb"], cb.N_AUG, cb.SEED)

    print(f"FAQ={len(data['kb'])}; train={len(train)}; test={len(test)}")
    print("Semua konfigurasi memakai data train yang sama; test hanya untuk evaluasi.")
    print("Konfigurasi\tHit@1\tHit@3\tPrecision@3\tMRR@3\tF1-macro")

    for name, ngram in (("TF-IDF char 2-4", (2, 4)), ("TF-IDF char 3-5", (3, 5))):
        texts, ids = cb.build_entries(data["kb"], train_pairs, augmentations)
        index = cb.Index(kind="tfidf", ngram=ngram).fit(texts, ids)
        metrics = cb.evaluate(index, queries, gold, k=3)
        print(
            f"{name}\t"
            f"{metrics['Hit@1']:.4f}\t"
            f"{metrics['Hit@3']:.4f}\t"
            f"{metrics['Precision@3']:.4f}\t"
            f"{metrics['MRR@3']:.4f}\t"
            f"{metrics['F1-macro (top-1)']:.4f}"
        )


if __name__ == "__main__":
    main()
