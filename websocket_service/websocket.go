package main

import (
	"crypto/tls"
	"encoding/json"
	"fmt"
	"log"
	"net/http"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

const tcpServerAddress = "localhost:8080"

type NewMessage struct {
	Action    string `json:"action"`
	Sender    string `json:"sender"`
	Recipient string `json:"recipient"`
	Content   string `json:"content"`
}

type JSONResponse struct {
	Status  string      `json:"status"`
	Message interface{} `json:"message"`
}

type ExtendedJSONResponse struct {
	JSONResponse
	Action string `json:"action"`
}

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

func sendTCPRequest(request string) (*JSONResponse, error) {
	config := &tls.Config{
		InsecureSkipVerify: true,
	}

	conn, err := tls.Dial("tcp", tcpServerAddress, config)
	if err != nil {
		return nil, fmt.Errorf("failed to connect to TCP server: %w", err)
	}
	defer conn.Close()

	_, err = conn.Write([]byte(request))
	if err != nil {
		return nil, fmt.Errorf("failed to send data to TCP server: %w", err)
	}

	response := make([]byte, 4096)
	n, err := conn.Read(response)
	if err != nil {
		return nil, fmt.Errorf("failed to read response from TCP server: %w", err)
	}

	var jsonResponse JSONResponse
	if err := json.Unmarshal(response[:n], &jsonResponse); err != nil {
		return nil, fmt.Errorf("failed to parse JSON response: %w", err)
	}

	return &jsonResponse, nil
}

func handleWebSocket(c *gin.Context) {
	conn, err := upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		log.Printf("Failed to set WebSocket upgrade: %v", err)
		return
	}
	defer conn.Close()

	for {
		_, message, err := conn.ReadMessage()
		if err != nil {
			log.Printf("Error reading message: %v", err)
			break
		}

		log.Printf("Received message: %s\n\n", message)

		var requestData map[string]string
		if err := json.Unmarshal(message, &requestData); err != nil {
			log.Printf("Error parsing JSON: %v", err)
			conn.WriteJSON(JSONResponse{
				Status:  "error",
				Message: "Invalid JSON format",
			})
			continue
		}

		fmt.Printf("action: %v senderID: %v recipientID: %v message: %v\n\n", requestData["action"], requestData["senderID"], requestData["recipientID"], requestData["message"])

		action, ok := requestData["action"]
		if !ok {
			conn.WriteJSON(JSONResponse{
				Status:  "error",
				Message: "Missing 'action' field",
			})
			continue
		}

		senderID := requestData["senderID"]
		recipientID := requestData["recipientID"]
		messageContent := requestData["message"]

		fmt.Printf("Sender: %v Recipient: %v Message: %v\n", senderID, recipientID, messageContent)

		var tcpRequest string
		switch action {

		case "send_text":

			timestamp := requestData["timestamp"]

			tcpRequest = fmt.Sprintf("send_text|%s|%s|%s|%s", senderID, recipientID, messageContent, timestamp)
			fmt.Printf("Request to tcp server: %v\n\n", tcpRequest)

			fmt.Printf("New message in chat: %v -> %v", senderID, recipientID)
			conn.WriteJSON(NewMessage{
				Action:    "new_message",
				Sender:    senderID,
				Recipient: recipientID,
				Content:   messageContent,
			})

		case "send_image":

			tcpRequest = fmt.Sprintf("send_image|%s|%s|%s", senderID, recipientID, messageContent)
			fmt.Printf("Request to tcp server: %v\n\n", tcpRequest)

		case "get_all_messages":

			tcpRequest = fmt.Sprintf("get_all_messages|%s|%s|", senderID, recipientID)
			fmt.Printf("Request to tcp server: %v\n\n", tcpRequest)

		case "delete_message":

			tcpRequest = fmt.Sprintf("delete_message|%s|%s|%s", senderID, recipientID, messageContent)
			fmt.Printf("Request to tcp server: %v\n\n", tcpRequest)

		case "get_chats":

			tcpRequest = fmt.Sprintf("get_chats|%s|%s|", senderID, "")
			fmt.Printf("Request to tcp server: %v\n\n", tcpRequest)

		default:
			conn.WriteJSON(JSONResponse{
				Status:  "error",
				Message: "Invalid action",
			})

			fmt.Printf("Error: %v", "Invalid action")
			continue
		}

		response, err := sendTCPRequest(tcpRequest)
		if err != nil {
			log.Printf("Error sending TCP request: %v", err)
			conn.WriteJSON(JSONResponse{
				Status:  "error",
				Message: err.Error(),
			})
			continue
		}

		final_response := ExtendedJSONResponse{
			JSONResponse: *response,
			Action:       action,
		}

		fmt.Printf("Response from tcp server: Type: %T, Value: %v\n\n", final_response, final_response)

		if err := conn.WriteJSON(final_response); err != nil {
			log.Printf("Error sending WebSocket response: %v", err)
			break
		}
	}
}

func main() {
	router := gin.Default()

	router.Use(cors.Default())

	router.GET("/ws", handleWebSocket)

	log.Println("WebSocket server listening on port 8081...")
	router.Run(":8081")

}
