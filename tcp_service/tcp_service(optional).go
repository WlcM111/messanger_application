package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"os"
	"sort"
	"strconv"
	"strings"

	"github.com/go-redis/redis/v8"
)

var ctx = context.Background()

// Redis клиент
var redisClient = redis.NewClient(&redis.Options{
	Addr: "localhost:6379",
})

type Message struct {
	Message  string `json:"message"`
	SenderID string `json:"senderID"`
}

func removeDuplicates(arr []string) []string {
	uniqueMap := make(map[string]bool)
	var result []string

	for _, value := range arr {
		if !uniqueMap[value] {
			result = append(result, value)
			uniqueMap[value] = true
		}
	}

	return result
}

func saveMessage(messageID, senderID, recipientID, content string) error {
	redisKey := fmt.Sprintf("chat:%s:%s", senderID, recipientID)

	messageData := fmt.Sprintf(`{"message": "%s", "senderID": "%s"}`, content, senderID)

	fmt.Printf("Save message: %v\n\n", messageData)
	return redisClient.HSet(ctx, redisKey, messageID, messageData).Err()
}

func getMessage(senderID, recipientID string) (Message, error) {

	key1 := fmt.Sprintf("chat:%s:%s", senderID, recipientID)
	key2 := fmt.Sprintf("chat:%s:%s", recipientID, senderID)

	type Entry struct {
		ID      int
		Message Message
	}

	getMaxMessageByKey := func(redisKey string) (Entry, error) {
		data, err := redisClient.HGetAll(ctx, redisKey).Result()
		if err != nil {
			return Entry{}, fmt.Errorf("ошибка получения данных из Redis: %v", err)
		}
		if len(data) == 0 {
			return Entry{}, fmt.Errorf("данные по ключу %s не найдены", redisKey)
		}

		var entries []Entry

		for idStr, msgJSON := range data {
			id, err := strconv.Atoi(idStr)
			if err != nil {
				log.Printf("Ошибка преобразования ID (%s): %v", idStr, err)
				continue
			}

			var msg Message
			if err := json.Unmarshal([]byte(msgJSON), &msg); err != nil {
				log.Printf("Ошибка декодирования JSON (%s): %v", msgJSON, err)
				continue
			}

			entries = append(entries, Entry{
				ID:      id,
				Message: msg,
			})
		}

		if len(entries) == 0 {
			return Entry{}, fmt.Errorf("нет валидных записей для ключа %s", redisKey)
		}

		sort.Slice(entries, func(i, j int) bool {
			return entries[i].ID > entries[j].ID
		})

		return entries[0], nil
	}

	msg1, err1 := getMaxMessageByKey(key1)
	msg2, err2 := getMaxMessageByKey(key2)

	if err1 != nil && err2 != nil {
		return Message{}, fmt.Errorf("не удалось получить сообщения ни для одного ключа: %v, %v", err1, err2)
	}

	if err1 == nil && (err2 != nil || msg1.ID >= msg2.ID) {
		return msg1.Message, nil
	}
	return msg2.Message, nil
}

func deleteMessage(messageID, senderID, recipientID string) error {
	redisKey := fmt.Sprintf("chat:%s:%s", senderID, recipientID)
	return redisClient.HDel(ctx, redisKey, messageID).Err()
}

type JSONResponse struct {
	Status  string      `json:"status"`
	Message interface{} `json:"message"`
}

func sendJSONResponse(conn net.Conn, status string, message interface{}) {
	response := JSONResponse{
		Status:  status,
		Message: message,
	}
	respBytes, err := json.Marshal(response)
	if err != nil {
		fmt.Println("Error marshaling JSON:", err)
		conn.Write([]byte(`{"status": "error", "message": "Internal server error"}`))
		return
	}

	conn.Write(respBytes)
}

func handleConnection(conn net.Conn) {
	defer conn.Close()

	buffer := make([]byte, 4096)
	n, err := conn.Read(buffer)
	if err != nil {
		fmt.Println("Error reading:", err.Error())
		return
	}

	request := strings.SplitN(string(buffer[:n]), "|", 5)
	if len(request) < 4 {
		sendJSONResponse(conn, "error", "Invalid request format")
		return
	}

	action, senderID, recipientID, messageContent := request[0], request[1], request[2], request[3]

	switch action {
	case "send_text":

		timestamp := request[4]

		if err := saveMessage(timestamp, senderID, recipientID, messageContent); err != nil {
			fmt.Println("Error saving message:", err)
			sendJSONResponse(conn, "error", "Failed to save message")
			return
		}

		fmt.Printf("From websocket: action: %v senderID: %v recipientID: %v message: %v\n\n", action, senderID, recipientID, messageContent)

		sendJSONResponse(conn, "success", fmt.Sprintf("Message sent with ID: %s", timestamp))

	case "send_image":

		tempFile, err := os.CreateTemp("", "image-*.jpg")
		if err != nil {
			fmt.Println("Error creating temp file:", err)
			sendJSONResponse(conn, "error", "Failed to create temporary file")
			return
		}
		defer os.Remove(tempFile.Name())
		defer tempFile.Close()

		if _, err := tempFile.Write([]byte(messageContent)); err != nil {
			fmt.Println("Error writing to temp file:", err)
			sendJSONResponse(conn, "error", "Failed to write image data")
			return
		}

		imageData, err := os.ReadFile(tempFile.Name())
		if err != nil {
			fmt.Println("Error reading temp file:", err)
			sendJSONResponse(conn, "error", "Failed to read image data")
			return
		}

		messageID := fmt.Sprintf("%d", len(imageData))
		if err := saveMessage(messageID, senderID, recipientID, string(imageData)); err != nil {
			fmt.Println("Error saving image message:", err)
			sendJSONResponse(conn, "error", "Failed to save image message")
			return
		}

		sendJSONResponse(conn, "success", fmt.Sprintf("Image sent with ID: %s", messageID))

	case "get_new_message":

		message, err := getMessage(senderID, recipientID)
		if err != nil {
			fmt.Println("Error retrieving message:", err)
			sendJSONResponse(conn, "error", "Message not found")
			return
		}

		sendJSONResponse(conn, "success", message)

	case "delete_message":

		messageID := messageContent
		if err := deleteMessage(messageID, senderID, recipientID); err != nil {
			fmt.Println("Error deleting message:", err)
			sendJSONResponse(conn, "error", "Failed to delete message")
			return
		}

		sendJSONResponse(conn, "success", "Message deleted")

	case "get_all_messages":

		keySenderToRecipient := fmt.Sprintf("chat:%s:%s", senderID, recipientID)
		keyRecipientToSender := fmt.Sprintf("chat:%s:%s", recipientID, senderID)

		messagesSenderToRecipient, err1 := redisClient.HGetAll(ctx, keySenderToRecipient).Result()
		if err1 != nil && err1 != redis.Nil {
			fmt.Println("Error retrieving messages from sender to recipient:", err1)
			sendJSONResponse(conn, "error", "Error retrieving messages")
			return
		}

		messagesRecipientToSender, err2 := redisClient.HGetAll(ctx, keyRecipientToSender).Result()
		if err2 != nil && err2 != redis.Nil {
			fmt.Println("Error retrieving messages from recipient to sender:", err2)
			sendJSONResponse(conn, "error", "Error retrieving messages")
			return
		}

		var allMessages []Message

		for messageID, messageData := range messagesSenderToRecipient {
			var msg struct {
				Message  string `json:"message"`
				SenderID string `json:"senderID"`
			}

			fmt.Printf("Пока не нужно: %v\n\n", messageID)

			if err := json.Unmarshal([]byte(messageData), &msg); err != nil {
				fmt.Println("Error parsing message JSON:", err)
				continue
			}

			allMessages = append(allMessages, msg)
		}

		for messageID, messageData := range messagesRecipientToSender {
			var msg struct {
				Message  string `json:"message"`
				SenderID string `json:"senderID"`
			}
			fmt.Printf("Пока не нужно: %v\n\n", messageID)

			if err := json.Unmarshal([]byte(messageData), &msg); err != nil {
				fmt.Println("Error parsing message JSON:", err)
				continue
			}

			allMessages = append(allMessages, msg)
		}

		fmt.Printf("List of messages:\n")

		for _, message := range allMessages {
			fmt.Printf("Message %v\n", message)
		}

		fmt.Printf("\n")

		sendJSONResponse(conn, "success", allMessages)

	case "get_chats":

		senderPattern1 := fmt.Sprintf("chat:%s:*", senderID)
		senderPattern2 := fmt.Sprintf("chat:*:%s", senderID)

		keys_1, err := redisClient.Keys(ctx, senderPattern1).Result()
		if err != nil {
			fmt.Println("Error retrieving chats:", err)
			sendJSONResponse(conn, "error", "Error retrieving chats")
			return
		}

		keys_2, err := redisClient.Keys(ctx, senderPattern2).Result()
		if err != nil {
			fmt.Println("Error retrieving chats:", err)
			sendJSONResponse(conn, "error", "Error retrieving chats")
			return
		}

		var chatList []string
		for _, key := range keys_1 {
			parts := strings.Split(key, ":")
			if len(parts) == 3 {
				chatList = append(chatList, parts[2])
			}
		}

		for _, key := range keys_2 {
			parts := strings.Split(key, ":")
			if len(parts) == 3 {
				chatList = append(chatList, parts[1])
			}
		}

		res_chatList := removeDuplicates(chatList)

		sendJSONResponse(conn, "success", res_chatList)

	default:
		sendJSONResponse(conn, "error", "Invalid action")
	}
}

func main() {
	cert, err := tls.LoadX509KeyPair("/Users/zorinmihail/Desktop/Messenger_app/msg_api/cert.pem", "/Users/zorinmihail/Desktop/Messenger_app/msg_api/key.pem")
	if err != nil {
		fmt.Println("Error loading TLS certificates:", err)
		return
	}

	config := &tls.Config{Certificates: []tls.Certificate{cert}}

	listener, err := tls.Listen("tcp", ":8080", config)
	if err != nil {
		fmt.Println("Error creating TCP server:", err.Error())
		return
	}
	defer listener.Close()

	fmt.Println("Secure TCP server listening on port 8080...")

	for {
		conn, err := listener.Accept()
		if err != nil {
			fmt.Println("Error accepting connection:", err.Error())
			return
		}
		go handleConnection(conn)
	}
}
